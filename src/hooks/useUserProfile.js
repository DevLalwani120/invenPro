import { useState, useEffect } from "react";
import { listenUser } from "../firebase/admin";

/**
 * Live Firestore profile (users/{uid}) of the signed-in user.
 * Returns { profile, profileLoading }.
 *  - profile is null when there is no signed-in user or no users/{uid} doc.
 */
export function useUserProfile(uid) {
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(!!uid);

  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setProfileLoading(false);
      return undefined;
    }
    setProfileLoading(true);
    const unsub = listenUser(
      uid,
      (p) => { setProfile(p); setProfileLoading(false); },
      () => { setProfile(null); setProfileLoading(false); }
    );
    return unsub;
  }, [uid]);

  return { profile, profileLoading };
}
