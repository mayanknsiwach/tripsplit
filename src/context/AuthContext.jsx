import { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';

const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

async function upsertUserProfile(user, explicitName = '') {
  if (!user?.uid) return;
  const userRef = doc(db, 'users', user.uid);
  const existingSnap = await getDoc(userRef);
  const existingData = existingSnap.exists() ? existingSnap.data() : null;

  const resolvedName =
    explicitName.trim() ||
    user.displayName ||
    existingData?.name ||
    (user.email ? user.email.split('@')[0] : 'Traveler');

  const profileData = {
    uid: user.uid,
    name: resolvedName,
    email: user.email || existingData?.email || '',
    photoURL: user.photoURL || existingData?.photoURL || null,
  };

  if (!existingSnap.exists()) {
    profileData.createdAt = serverTimestamp();
  }

  await setDoc(userRef, profileData, { merge: true });
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  async function signInWithGoogle() {
    const result = await signInWithPopup(auth, googleProvider);
    await upsertUserProfile(result.user);
    return result.user;
  }

  async function signUpWithEmail(name, email, password) {
    const trimmedName = name.trim();
    const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (trimmedName) {
      await updateProfile(result.user, { displayName: trimmedName });
    }
    await upsertUserProfile(result.user, trimmedName);
    setCurrentUser({ ...result.user, displayName: trimmedName || result.user.displayName });
    return result.user;
  }

  async function signInWithEmail(email, password) {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    await upsertUserProfile(result.user);
    return result.user;
  }

  async function logout() {
    await signOut(auth);
  }

  const value = {
    currentUser,
    loading,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
