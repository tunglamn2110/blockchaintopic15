import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User, Role } from '@/types';
import { web3Service } from '@/services/web3';

interface WalletState {
  address: string | null;
  isConnected: boolean;
  balance: string;
  chainId: number | null;
}

interface UserState {
  user: User | null;
  isRegistered: boolean;
}

interface AppState {
  // Wallet state
  wallet: WalletState;
  setWallet: (wallet: Partial<WalletState>) => void;
  resetWallet: () => void;

  // User state
  userState: UserState;
  setUser: (user: User | null) => void;
  clearUser: () => void;

  // UI state
  isLoading: boolean;
  setLoading: (loading: boolean) => void;

  // Selected role for current session
  currentRole: Role;
  setCurrentRole: (role: Role) => void;

  // Restore wallet connection
  restoreWallet: () => Promise<void>;

  // Reset everything (for logout)
  resetAll: () => void;
}

const initialWalletState: WalletState = {
  address: null,
  isConnected: false,
  balance: '0',
  chainId: null,
};

const initialUserState: UserState = {
  user: null,
  isRegistered: false,
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      // Wallet state
      wallet: initialWalletState,
      setWallet: (wallet) =>
        set((state) => ({
          wallet: { ...state.wallet, ...wallet },
        })),
      resetWallet: () => set({ wallet: initialWalletState }),

      // User state
      userState: initialUserState,
      setUser: (user) =>
        set({
          userState: {
            user,
            isRegistered: !!user,
          },
        }),
      clearUser: () => set({ userState: initialUserState }),

      // UI state
      isLoading: false,
      setLoading: (isLoading) => set({ isLoading }),

      // Current role
      currentRole: Role.None,
      setCurrentRole: (currentRole) => set({ currentRole }),

      // Restore wallet connection from MetaMask
      restoreWallet: async () => {
        if (typeof window !== 'undefined' && (window as any).ethereum) {
          try {
            const web3 = (window as any).ethereum;
            const accounts = await web3.request({ method: 'eth_accounts' });
            if (accounts && accounts.length > 0) {
              await web3Service.connect(web3);
              const address = accounts[0];
              const balance = await web3Service.getBalance(address);
              set({
                wallet: {
                  address,
                  isConnected: true,
                  balance,
                  chainId: null,
                }
              });
            }
          } catch (e) {
            console.warn('Could not restore wallet:', e);
          }
        }
      },

      // Reset everything for logout
      resetAll: () => {
        // Clear all persisted storage
        localStorage.removeItem('ridechain-storage');

        // Reset state
        set({
          wallet: initialWalletState,
          userState: initialUserState,
          currentRole: Role.None,
          isLoading: false,
        });

        // Disconnect web3
        web3Service.disconnect();
      },
    }),
    {
      name: 'ridechain-storage',
      partialize: (state) => ({
        currentRole: state.currentRole,
        userState: state.userState,
      }),
    }
  )
);
