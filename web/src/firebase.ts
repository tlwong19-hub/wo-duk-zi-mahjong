import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import firebaseConfig from './firebase-applet-config.json'

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId)
export const auth = getAuth(app)

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const
export type OperationType = (typeof OperationType)[keyof typeof OperationType]

export interface FirestoreErrorInfo {
  error: string
  operationType: OperationType
  path: string | null
  authInfo: {
    userId?: string | null
    email?: string | null
    emailVerified?: boolean | null
    isAnonymous?: boolean | null
    tenantId?: string | null
    providerInfo?: { providerId?: string | null; email?: string | null }[]
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const u = auth.currentUser
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo: u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo))
  throw new Error(JSON.stringify(errInfo))
}

export async function signInWithGoogle(): Promise<User | null> {
  if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
    const u = new URL(window.location.href)
    u.hostname = 'localhost'
    window.location.replace(u.toString())
    return null
  }
  const provider = new GoogleAuthProvider()
  const res = await signInWithPopup(auth, provider)
  return res.user
}

export async function signInWithGoogleForMobileBridge(): Promise<{
  idToken: string | null
  accessToken: string | null
}> {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const res = await signInWithPopup(auth, provider)
  const cred = GoogleAuthProvider.credentialFromResult(res)
  return {
    idToken: cred?.idToken ?? null,
    accessToken: cred?.accessToken ?? null,
  }
}

export async function signInWithGoogleCredential(
  idToken?: string | null,
  accessToken?: string | null,
): Promise<User> {
  const cred = GoogleAuthProvider.credential(idToken || null, accessToken || null)
  const res = await signInWithCredential(auth, cred)
  return res.user
}

export function normalizeLoginIdentifier(raw: string): string {
  const clean = raw.trim()
  if (!clean) return ''
  return clean.includes('@') ? clean : `${clean.toLowerCase()}@wodukzi.app`
}

export function isEmbeddedMobileApp(): boolean {
  if (typeof window === 'undefined') return false
  if (window.location.hostname === 'appassets.local') return true
  const bridge = (window as unknown as { AndroidBridge?: { isNative?: () => boolean } }).AndroidBridge
  return Boolean(bridge?.isNative?.())
}

export async function signInWithEmail(emailOrUsername: string, password: string): Promise<User> {
  const res = await signInWithEmailAndPassword(auth, normalizeLoginIdentifier(emailOrUsername), password)
  return res.user
}

export async function registerWithEmail(
  emailOrUsername: string,
  password: string,
  displayName: string,
): Promise<User> {
  const res = await createUserWithEmailAndPassword(auth, normalizeLoginIdentifier(emailOrUsername), password)
  const cleanName = displayName.trim().slice(0, 40)
  if (cleanName) {
    await updateProfile(res.user, { displayName: cleanName })
  }
  return res.user
}

export async function signOutUser(): Promise<void> {
  await signOut(auth)
}

export { onAuthStateChanged }
export type { User }
