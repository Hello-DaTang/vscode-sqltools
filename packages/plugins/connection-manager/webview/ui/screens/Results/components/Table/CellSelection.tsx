import React from 'react';
export interface SelectedCell { rowId: string | number; column: string; }
export const CellSelection = React.createContext<{
  selected: SelectedCell | null;
  select: (cell: SelectedCell | null) => void;
  canEdit: (column: string) => boolean;
  editCell: (rowId: string | number, column: string) => void;
}>({ selected: null, select: () => {}, canEdit: () => false, editCell: () => {} });
