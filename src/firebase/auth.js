import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
} from "firebase/auth";
import { auth }                          from "./config";
import { upsertUser, addLoginLog }       from "./admin";
import { ADMIN_EMAIL }                  from "./config";

// Signup = access REQUEST. The account is created but stays "pending" until
// the Super Admin / an Admin approves it from Admin Panel -> Requests.
// Firebase allows one account per email, so a person can only ever request once.
export const signup = async (email, password, name) => {
  const result = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(result.user, { displayName: name });
  const isSuper = email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
  await upsertUser(result.user.uid, {
    name, email: email.trim().toLowerCase(), role: isSuper ? "admin" : "user",
    status: isSuper ? "approved" : "pending",
    active: isSuper,
    requestedAt: new Date(),
    createdAt: new Date(),
  });
  if (isSuper) await addLoginLog(result.user.uid, email, name);
  return result.user;
};

export const login = async (email, password) => {
  const result = await signInWithEmailAndPassword(auth, email, password);
  // Log login
  await addLoginLog(result.user.uid, email, result.user.displayName || email);
  return result.user;
};

/** Change display name (Auth profile + Firestore users/{uid}). */
export const changeDisplayName = async (name) => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const clean = name.trim();
  await updateProfile(user, { displayName: clean });
  await upsertUser(user.uid, { name: clean });
  return clean;
};

/** Change password. Firebase needs a recent login, so re-verify the current password first. */
export const changePassword = async (currentPassword, newPassword) => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, cred);
  await updatePassword(user, newPassword);
};

export const logout = () => signOut(auth);

export const forgotPassword = (email) => sendPasswordResetEmail(auth, email);
