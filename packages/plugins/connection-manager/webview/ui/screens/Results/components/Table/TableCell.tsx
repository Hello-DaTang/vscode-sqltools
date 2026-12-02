import React, { useContext } from 'react';
import { Table as MTable } from '@devexpress/dx-react-grid-material-ui';
import { CellValue } from './CellValue';
import { CellSelection } from './CellSelection';
import { clipboardInsert } from '../../../../lib/utils';
import style from './style.m.scss';
const boolOrNull = (v: any) => v === true || v === false || v === null;
export const isObjOrArray = (v: any) => v !== null && typeof v === 'object';
const TableCell = (props: MTable.DataCellProps & { className?: string }) => {
  const { selected, select, canEdit, editCell } = useContext(CellSelection);
  const cell = { rowId: props.tableRow.rowId, column: props.column.name };
  const active = selected?.rowId === cell.rowId && selected?.column === cell.column;
  const displayAsCode = isObjOrArray(props.value);
  const classes = [style.tableCell];
  if (displayAsCode) classes.push(style.tableCellSyntax);
  if (boolOrNull(props.value)) classes.push(style.centered);
  if (active) classes.push(style.selectedCell);
  if (props.className) classes.push(props.className);
  const tooltip = props.value === null ? 'NULL' : displayAsCode ? JSON.stringify(props.value) : String(props.value ?? '');
  return (
    <MTable.Cell
      {...props}
      data-rowindex={cell.rowId}
      data-colname={cell.column}
      className={classes.join(' ')}
      title={tooltip}
      tabIndex={0}
      onFocus={() => select(cell)}
      onClick={event => { event.currentTarget.focus(); select(cell); }}
      onDoubleClick={() => { if (canEdit(cell.column)) editCell(cell.rowId, cell.column); }}
      onKeyDown={event => {
        if (event.key === 'F2' && canEdit(cell.column)) { event.preventDefault(); editCell(cell.rowId, cell.column); }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
          event.preventDefault();
          clipboardInsert(props.value);
        }
      }}
    >
      <CellValue value={props.value} isCode={displayAsCode} />
    </MTable.Cell>
  );
};
export default TableCell;
