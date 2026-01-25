import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type UserType = 'developer' | 'worker' | null;

interface UserState {
  userType: UserType;
  hasSelectedType: boolean;

  // Actions
  setUserType: (type: UserType) => void;
  resetUserType: () => void;
}

export const useUserStore = create<UserState>()(
  persist(
    (set) => ({
      userType: null,
      hasSelectedType: false,

      setUserType: (type) =>
        set({
          userType: type,
          hasSelectedType: true,
        }),

      resetUserType: () =>
        set({
          userType: null,
          hasSelectedType: false,
        }),
    }),
    {
      name: 'comqute-user',
      partialize: (state) => ({
        userType: state.userType,
        hasSelectedType: state.hasSelectedType,
      }),
    }
  )
);
