import { createContext, useContext } from 'react';

export type Tab = 'home' | 'companion' | 'journal' | 'game' | 'circles' | 'parent' | 'admin';

/** Lets any screen open the crisis support sheet (rendered once, in App). */
export const CrisisContext = createContext<{ openCrisis: () => void }>({ openCrisis: () => {} });

export function useCrisis() {
  return useContext(CrisisContext);
}
