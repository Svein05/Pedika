import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const provider = vi.hoisted(() => ({
  auth: { languageCode: null as string | null, currentUser: null },
  validate: vi.fn(), create: vi.fn(), verify: vi.fn(), signIn: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase/auth', () => ({
  getAuth: () => provider.auth,
  GoogleAuthProvider: class {}, signInWithPopup: vi.fn(),
  signInWithEmailAndPassword: provider.signIn,
  createUserWithEmailAndPassword: provider.create,
  validatePassword: provider.validate,
  sendEmailVerification: provider.verify,
  sendPasswordResetEmail: vi.fn(), signOut: vi.fn(), onAuthStateChanged: vi.fn(),
}));
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  vi.stubEnv('VITE_FIREBASE_API_KEY','test-public-key');
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN','test.firebaseapp.com');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID','test-project');
});
afterEach(() => vi.unstubAllEnvs());
describe('registration against the configured provider policy', () => {
  it('checks the provider policy before creating a user or sending verification', async () => {
    provider.validate.mockResolvedValue({ isValid: false });
    const { emailLogin } = await import('../src/auth');
    await expect(emailLogin('test@example.com','Prueba123!',true)).rejects.toThrow('política');
    expect(provider.create).not.toHaveBeenCalled(); expect(provider.verify).not.toHaveBeenCalled();
  });
  it('requests verification in Spanish after successful account creation', async () => {
    provider.validate.mockResolvedValue({ isValid: true });
    const user={uid:'test-user'};provider.create.mockResolvedValue({user});
    const { emailLogin } = await import('../src/auth');
    await emailLogin('test@example.com','Prueba123!',true);
    expect(provider.auth.languageCode).toBe('es');
    expect(provider.verify).toHaveBeenCalledWith(user);
  });
  it('does not apply registration requirements to an existing account sign-in', async () => {
    provider.signIn.mockResolvedValue({user:{uid:'existing-user'}});
    const { emailLogin } = await import('../src/auth');
    await emailLogin('test@example.com','old-password',false);
    expect(provider.validate).not.toHaveBeenCalled();
    expect(provider.signIn).toHaveBeenCalledWith(provider.auth,'test@example.com','old-password');
  });
});
