import React from 'react';
export interface SelectedCell { rowId: string | number; column: string; }
export const CellSelection = React.createContext<{
  selected: SelectedCell | null;
  select: (cell: SelectedCell | null) => void;
}>({ selected: null, select: () => {} });
