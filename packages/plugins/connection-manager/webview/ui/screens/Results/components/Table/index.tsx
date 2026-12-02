import { t, isChinese } from '../../../../lib/i18n';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Paper from '@material-ui/core/Paper';
import {
  SortingState,
  IntegratedSorting,
  FilteringState,
  IntegratedFiltering,
  DataTypeProvider,
  PagingState,
  CustomPaging,
  PagingStateProps,
  TableColumnResizingProps,
  Filter,
} from '@devexpress/dx-react-grid';

import {
  Grid,
  VirtualTable,
  TableHeaderRow,
  TableFilterRow,
  TableColumnResizing,
  PagingPanel,
} from '@devexpress/dx-react-grid-material-ui';
import { availableFilterOperations, MenuActions } from '../../constants';
import TableFilterRowCell from './TableFilterRowCell';
import PagingPanelContainer from './PagingPanelContainer';
import FilterIcon from './FilterIcon';
import TableCell from './TableCell';
import computeColumnWidths from './computeColumnWidths';
import sendMessage from '../../../../lib/messages';
import { CellSelection, SelectedCell } from './CellSelection';
import { UIAction } from '../../../Settings/actions';
import { filterPredicate } from '../../lib/filterPredicate';
import SortLabel from './SortLabel';
import { toRegEx, clipboardInsert } from '../../../../lib/utils';
import GridRoot from './GridRoot';
import QueryError from '../QueryError';
import FooterActions from '../FooterActions';
import { MenuProvider } from '../../context/MenuContext';
import useCurrentResult from '../../hooks/useCurrentResult';
import useContextAction from '../../hooks/useContextAction';

// Menu action IDs remain in English; only displayed labels are localized.
const menuLabels: Record<string, string> = {
  [MenuActions.EditCellOption]: '编辑单元格',
  [MenuActions.FilterByValueOption]: '按 {contextAction} 筛选',
  [MenuActions.ReRunQueryOption]: '重新执行此查询',
  [MenuActions.ClearSelection]: '清除选择',
  [MenuActions.ClearFiltersOption]: '清除全部筛选',
  [MenuActions.CopyCellOption]: '复制 {contextAction}',
  [MenuActions.CopyRowOption]: '复制此行 (JSON)',
  [MenuActions.SaveCSVOption]: '将结果保存为 CSV',
  [MenuActions.SaveJSONOption]: '将结果保存为 JSON',
  [MenuActions.OpenEditorWithValueOption]: '在编辑器中打开 {contextAction}',
  [MenuActions.OpenEditorWithRowOption]: '在编辑器中打开此行 (JSON)',
};
const menuLabel = (action: MenuActions) => t(action, menuLabels[action] || action);

const Table = ({ setContextState }) => {
  const [filters, setFilters] = useState<(Filter & { regex?: RegExp })[]>([]);
  const [selected, select] = useState<SelectedCell | null>(null);
  const { exportResults, reRunQuery } = useContextAction();
  const { result } = useCurrentResult();
  const { results: rows = [], cols = [], error, messages = [], page, pageSize, total, queryType, queryParams, requestId } = result || {};

  useEffect(() => { select(null); }, [result?.resultId]);

  const canEdit = (column: string) => !!result?.editableColumns?.includes(column);
  const editCell = (rowId: string | number, column: string) => {
    const rowIndex = Number(rowId);
    if (!canEdit(column) || !rows[rowIndex] || !result) return;
    sendMessage(UIAction.CALL, { command: `${process.env.EXT_NAMESPACE}.editTableCell`, args: [{
      connId: result.connId, requestId: result.requestId, resultId: result.resultId,
      rowIndex, column, value: rows[rowIndex][column],
      tableName: [result.queryParams?.schema, result.queryParams?.label].filter(Boolean).join('.'),
    }] });
  };

  const columnExtensions = useMemo(() => cols.map(columnName => ({ columnName, predicate: filterPredicate })), [cols]);

  const showPagination = useMemo(() => Math.max(total ?? 0, rows.length) > pageSize, [total, rows]);

  const { columnObjNames, columnNames } = useMemo(() => {
    const columnNames = cols.length > 0 ? cols : [''];
    return { columnNames, columnObjNames: cols.map(title => ({ name: title, title })) };
  }, [cols]);

  const changePage = (page: number) => {
    setContextState({ loading: true });
    sendMessage(UIAction.CALL, {
      command: `${process.env.EXT_NAMESPACE}.${queryType}`,
      args: [queryParams, { page, pageSize: pageSize ?? 50, requestId, connId: result?.connId }],
    });
  };

  const changeFilters = useCallback((newFilters: typeof filters = []) => {
    newFilters = newFilters.map(filter => {
      if (filter.operation === 'regex')
        filter.regex = toRegEx(filter.value);
      return filter;
    });
    setFilters(newFilters);
  }, [setFilters]);

  const onMenuOpen = useCallback(({ rowindex, colname }) => {
    if (rowindex !== undefined && colname !== undefined) select({ rowId: Number(rowindex), column: colname });
  }, []);

  const defaultColumnWidths = useMemo(() => computeColumnWidths(cols ?? [], rows ?? []), [...cols, rows && rows.length]);
  const [columnWidthOverrides, setColumnWidthOverrides] = useState<Record<string, string | number>>({});
  const updateWidths: TableColumnResizingProps["onColumnWidthsChange"] = useCallback((newColsInfo) =>
    setColumnWidthOverrides(oldOverrides => {
      const newOverrides = { ...oldOverrides };
      for (const { columnName, width } of newColsInfo) {
        if (width !== defaultColumnWidths[columnName] || columnName in oldOverrides)
          newOverrides[columnName] = width;
      }
      return newOverrides;
    }), [defaultColumnWidths]);
  const columnWidths = Object.entries({ ...defaultColumnWidths, ...columnWidthOverrides })
    .map(([columnName, width]) => ({ columnName, width }));

  const menuActions = {
    [MenuActions.ReRunQueryOption]: reRunQuery,
    [MenuActions.SaveCSVOption]: exportResults,
    [MenuActions.SaveJSONOption]: exportResults,
  }

  const onMenuSelect = useCallback((choice: string, { rowindex, colname }) => {
    rowindex = Number(rowindex);
    const selectedRows = rows[rowindex];
    const cellValue = (rows[rowindex] ?? {})[colname];
    switch (choice) {
      case MenuActions.EditCellOption:
        return editCell(rowindex, colname);
      case MenuActions.FilterByValueOption:
        const newFilters = [...filters];
        const filterIndex = newFilters.findIndex(filter => filter.columnName === colname);
        if (filterIndex !== -1) newFilters.splice(filterIndex, 1);
        newFilters.push({
          columnName: colname,
          operation: 'equal',
          value: cellValue,
        });
        setFilters(newFilters);
        return select(null);
      case MenuActions.CopyCellOption:
      case MenuActions.CopyRowOption:
        return clipboardInsert(choice === MenuActions.CopyCellOption ? cellValue : selectedRows);
      case MenuActions.ClearFiltersOption:
        setFilters([]);
      case MenuActions.ClearSelection:
        return select(null);
      case MenuActions.OpenEditorWithValueOption:
      case MenuActions.OpenEditorWithRowOption:
        return sendMessage(UIAction.CALL, {
          command: `${process.env.EXT_NAMESPACE}.insertText`,
          args: [choice === MenuActions.OpenEditorWithValueOption ? `${cellValue}` : JSON.stringify(selectedRows, null, 2)],
        });
      case MenuActions.ReRunQueryOption:
      case MenuActions.SaveCSVOption:
      case MenuActions.SaveJSONOption:
        return menuActions[choice](choice);
    }
  }, [selected, JSON.stringify(filters), rows, rows.length, result?.resultId]);

  const getMenuOptions = useCallback(({ colname, rowindex }) => {
    rowindex = Number(rowindex);
    const row = rows[rowindex];
    const cellOptions = [];
    const filterOptions = [];
    const queryOptions = [MenuActions.ReRunQueryOption];
    const rowOptions = row ? [
      MenuActions.CopyRowOption,
      MenuActions.OpenEditorWithRowOption,
    ] : [];
    const resultOptions = row ? [
      MenuActions.SaveCSVOption,
      MenuActions.SaveJSONOption,
    ] : [];

    if (row) {
      if (canEdit(colname)) cellOptions.push(MenuActions.EditCellOption);
      let cellValue = row[colname];
      const cellValueIsObject = cellValue && (Array.isArray(cellValue) ?? cellValue.toString() === '[object Object]');
      const replaceString = cellValueIsObject ? t('Cell Value', '单元格值') : `'${cellValue}'`;
      if (typeof cellValue !== 'undefined' && !cellValueIsObject) {
        cellOptions.push({
          label: menuLabel(MenuActions.FilterByValueOption).replace('{contextAction}', replaceString),
          value: MenuActions.FilterByValueOption,
        });
      }
      cellOptions.push(
        {
          label: menuLabel(MenuActions.CopyCellOption).replace('{contextAction}', replaceString),
          value: MenuActions.CopyCellOption,
        },
        {
          label: menuLabel(MenuActions.OpenEditorWithValueOption).replace('{contextAction}', replaceString),
          value: MenuActions.OpenEditorWithValueOption,
        },
      );
    }
    if (filters.length > 0) {
      filterOptions.push(MenuActions.ClearFiltersOption);
    }
    if (selected) {
      filterOptions.push(MenuActions.ClearSelection);
    }

    let options = [];
    if (cellOptions.length > 0) {
      options = options.concat(cellOptions);
      options.push(MenuActions.Divider);
    }
    if (filterOptions.length > 0) {
      options = options.concat(filterOptions);
      options.push(MenuActions.Divider);
    }
    if (rowOptions.length > 0) {
      options = options.concat(rowOptions);
      options.push(MenuActions.Divider);
    }
    if (queryOptions.length > 0) {
      options = options.concat(queryOptions);
      options.push(MenuActions.Divider);
    }
    if (resultOptions.length > 0) {
      options = options.concat(resultOptions);
    }
    if (options[options.length - 1] === MenuActions.Divider) {
      options.pop()
    }
    return options.map(option => typeof option === 'string' && option !== MenuActions.Divider ? { value: option, label: menuLabel(option as MenuActions) } : option);
  }, [selected, JSON.stringify(filters), rows, rows.length]);

  let pagingProps: PagingStateProps = {};
  if (typeof page === 'number') {
    pagingProps = {
      currentPage: page,
      onCurrentPageChange: changePage
    };
  } else {
    pagingProps = {
      defaultCurrentPage: 0
    };
  }
  if (!result) return null;
  if (result.section === 'ddl' && !error) return <Paper square elevation={0} className="result" style={{ flexDirection: 'column', overflow: 'hidden' }}><pre style={{ flex: 1, overflow: 'auto', whiteSpace: 'pre', userSelect: 'text' }}>{rows[0]?.DDL || t('DDL unavailable', 'DDL 不可用')}</pre><FooterActions /></Paper>;

  return (
    <CellSelection.Provider value={{ selected, select, canEdit, editCell }}>
    <MenuProvider
      onOpen={onMenuOpen}
      getOptions={getMenuOptions}
      onSelect={onMenuSelect}
    >
      <Paper square elevation={0} className="result">
        {error && <QueryError messages={messages} />}
        {!error && <Grid rows={rows} columns={columnObjNames} rootComponent={GridRoot}>
          <DataTypeProvider for={columnNames} availableFilterOperations={availableFilterOperations} />
          <SortingState />
          <IntegratedSorting />
          <FilteringState filters={filters} onFiltersChange={changeFilters} />
          <IntegratedFiltering columnExtensions={columnExtensions} />
          <PagingState pageSize={pageSize ?? 50} {...pagingProps} />
          <CustomPaging totalCount={total ?? rows.length} />
          <VirtualTable estimatedRowHeight={28} cellComponent={TableCell} messages={{ noData: t('No data', '没有数据') }} />
          <TableColumnResizing columnWidths={columnWidths} onColumnWidthsChange={updateWidths} />
          <TableHeaderRow showSortingControls sortLabelComponent={SortLabel} />
          <TableFilterRow
            cellComponent={TableFilterRowCell}
            showFilterSelector
            iconComponent={FilterIcon}
            messages={(isChinese() ? { regex: '正则表达式', contains: '包含', equal: '等于', notEqual: '不等于', startsWith: '开头为', endsWith: '结尾为', greaterThan: '大于', greaterThanOrEqual: '大于或等于', lessThan: '小于', lessThanOrEqual: '小于或等于' } : { regex: 'RegEx' }) as any}
          />
          {<PagingPanel containerComponent={PagingPanelContainer(showPagination)} messages={{ info: ({ from, to, count }) => count === 0 ? t('0 records', '共 0 条记录') : t(`${from} to ${to} of ${count}`, `第 ${from}–${to} 条，共 ${count} 条`), rowsPerPage: t('Rows per page:', '每页行数：') }} />}
        </Grid>}
      </Paper>
    </MenuProvider>
    </CellSelection.Provider>
  );
}


export default Table;