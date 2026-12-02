import { buildCellUpdate, editableColumns, OracleEditColumn } from './cell-edit';
const col = (name: string, type: string, pk: string | null = null): OracleEditColumn => ({ name, type, pk, identity: 'NO', hidden: 'NO', virtual: 'NO' });
const columns = [col('ID', 'NUMBER', '1'), col('TENANT', 'VARCHAR2', '2'), col('NAME', 'VARCHAR2'), col('CREATED', 'DATE')];
const table = { schema: 'APP', label: 'ORDERS' };
const row = { ID: '12', TENANT: 'A', NAME: 'original' };

describe('Oracle cell editing', () => {
  it('binds values and matches all key columns plus the previous value', () => {
    const result = buildCellUpdate(table, columns, row, 'NAME', "x' OR 1=1");
    expect(result.sql).toBe('UPDATE "APP"."ORDERS" SET "NAME" = :newValue WHERE "ID" = :pk0 AND "TENANT" = :pk1 AND ("NAME" = :oldValue OR ("NAME" IS NULL AND :oldValue IS NULL))');
    expect(result.binds).toEqual({ newValue: "x' OR 1=1", oldValue: 'original', pk0: 12, pk1: 'A' });
  });
  it('preserves NULL as a bind value', () => {
    expect(buildCellUpdate(table, columns, { ...row, NAME: null }, 'NAME', null).binds).toEqual({ newValue: null, oldValue: null, pk0: 12, pk1: 'A' });
  });
  it('rejects missing or unsupported keys, key changes and unsafe numbers', () => {
    expect(editableColumns(columns, ['ID', 'NAME'])).toEqual([]);
    expect(editableColumns(columns, ['ID', 'TENANT', 'NAME', 'CREATED'])).toEqual(['NAME']);
    expect(() => buildCellUpdate(table, columns, row, 'ID', '13')).toThrow();
    expect(() => buildCellUpdate(table, columns, { ...row, ID: '9007199254740993' }, 'NAME', 'x')).toThrow();
    expect(() => buildCellUpdate(table, [col('NAME', 'VARCHAR2')], row, 'NAME', 'x')).toThrow();
  });
  it('does not use synthetic NO or virtual columns as a key', () => {
    expect(editableColumns([col('NO', 'NUMBER', '1'), col('NAME', 'VARCHAR2')], ['NO', 'NAME'])).toEqual([]);
    expect(editableColumns([{ ...columns[0], virtual: 'YES' }, ...columns.slice(1)], ['ID', 'TENANT', 'NAME'])).toEqual([]);
  });
});
