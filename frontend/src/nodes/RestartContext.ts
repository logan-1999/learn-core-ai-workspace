import { createContext } from 'react';

export const RestartContext = createContext<{
  enabled: boolean;
  disabledReason: string;
  restart: (nodeId: string) => void;
} | null>(null);