import { createContext } from 'react';

/** Sidebar element where the current page renders its own sub-navigation. */
export const SidebarSlotContext = createContext<HTMLElement | null>(null);
