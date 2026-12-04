import { firebaseConfig } from './config.js?v=auth20261202';
import {
  initializeApp, initializeAuth, browserSessionPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
  getDatabase, ref, get, set, onValue, serverTimestamp
} from './firebase-sdk.js';

const source = window.AlexandraLiveUnits;
const app = initializeApp({ ...firebaseConfig, databaseURL: source.databaseURL });
const auth = initializeAuth(app, { persistence: browserSessionPersistence });
auth.languageCode = 'cs';
const db = getDatabase(app);

export const watchSession = callback => onAuthStateChanged(auth, callback);
export const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const logout = () => signOut(auth);
export const sendReset = email => sendPasswordResetEmail(auth, email, { url: 'https://www.rezidencealexandra.cz/administrace/' });
export const canEdit = async user => (await get(ref(db, 'editors/' + user.uid))).val() === true;
export const listenConnection = callback => onValue(ref(db, '.info/connected'), snapshot => callback(snapshot.val() === true));
export const read = async () => Object.assign({}, ...await Promise.all([source.read(window.ALEXANDRA_UNITS), source.readParking()]));

export async function saveStatus(id, status, previous) {
  const path = ref(db, (typeof id === 'number' ? 'units/' : 'parking/') + source.key(id));
  try {
    // The rules accept exactly the next revision of an existing unit.
    await set(path, { status, revision: previous.revision + 1, updatedAt: serverTimestamp() });
  } catch (error) {
    const current = (await get(path)).val();
    if (current && current.revision !== previous.revision) {
      return { conflict: true, current };
    }
    throw error;
  }
  return { conflict: false };
}
