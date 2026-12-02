import { DdlColumn, DdlConstraint, DdlKeyColumn, columnType, readOracleDefinition, renderTableDdl } from './ddl';

const column = (name: string, options: Partial<DdlColumn> = {}): DdlColumn => ({
  COLUMN_NAME: name, DATA_TYPE: 'NUMBER', DATA_TYPE_OWNER: null, DATA_LENGTH: 22,
  CHAR_LENGTH: 0, CHAR_USED: null, DATA_PRECISION: null, DATA_SCALE: null,
  NULLABLE: 'Y', DATA_DEFAULT: null, DEFAULT_ON_NULL: 'NO', VIRTUAL_COLUMN: 'NO',
  IDENTITY_COLUMN: 'NO', HIDDEN_COLUMN: 'NO', ...options,
});
const columns = [column('ID', { DATA_PRECISION: '10', DATA_SCALE: '0', NULLABLE: 'N' }),
  column('NAME', { DATA_TYPE: 'VARCHAR2', CHAR_LENGTH: '40', DATA_LENGTH: '160', CHAR_USED: 'C', DATA_DEFAULT: "'x'" })];
const pk: DdlConstraint = { CONSTRAINT_NAME: 'PK_T', CONSTRAINT_TYPE: 'P', SEARCH_CONDITION: null,
  STATUS: 'ENABLED', VALIDATED: 'VALIDATED', DEFERRABLE: 'NOT DEFERRABLE', DEFERRED: 'IMMEDIATE', DELETE_RULE: null };
const keys: DdlKeyColumn[] = [{ CONSTRAINT_NAME: 'PK_T', COLUMN_NAME: 'ID', REFERENCED_OWNER: null, REFERENCED_TABLE: null, REFERENCED_COLUMN: null }];

describe('Oracle logical DDL fallback', () => {
  it('preserves types, default values and primary keys', () => {
    const ddl = renderTableDdl('APP', 'T', columns, [pk], keys);
    expect(ddl).toContain('CREATE TABLE "APP"."T"');
    expect(ddl).toContain('"ID" NUMBER(10,0) NOT NULL');
    expect(ddl).toContain('"NAME" VARCHAR2(40 CHAR) DEFAULT \'x\'');
    expect(ddl).toContain('CONSTRAINT "PK_T" PRIMARY KEY ("ID")');
    expect(ddl).toContain('Not a complete export');
    expect(columnType(column('X', { DATA_SCALE: '2' }))).toBe('NUMBER(*,2)');
    expect(columnType(column('X', { DATA_TYPE: 'NVARCHAR2', CHAR_LENGTH: '30' }))).toBe('NVARCHAR2(30)');
  });
  it('returns native metadata unchanged when available', async () => {
    const read = jest.fn().mockResolvedValue([{ DDL: 'native DDL' }]);
    expect(await readOracleDefinition(read, 'APP', 'T', 'TABLE')).toBe('native DDL');
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('uses only bound SELECT dictionary queries after ORA-16000', async () => {
    const read = jest.fn()
      .mockRejectedValueOnce(Object.assign(new Error('ORA-16000'), { errorNum: 16000 }))
      .mockResolvedValueOnce(columns).mockResolvedValueOnce([pk]).mockResolvedValueOnce(keys);
    expect(await readOracleDefinition(read, 'APP', 'T', 'TABLE')).toContain('CREATE TABLE "APP"."T"');
    expect(read).toHaveBeenCalledTimes(4);
    expect(read.mock.calls.slice(1).every(([sql, binds]) => sql.startsWith('SELECT ') && binds.owner === 'APP' && binds.name === 'T')).toBe(true);
  });
  it('falls back for views and propagates unrelated errors', async () => {
    const read = jest.fn().mockRejectedValueOnce(new Error('ORA-16000')).mockResolvedValueOnce([{ TEXT: 'SELECT 1 AS X FROM SYS.DUAL' }]);
    expect(await readOracleDefinition(read, 'APP', 'V', 'VIEW')).toContain('CREATE VIEW "APP"."V" AS');
    const failed = jest.fn().mockRejectedValue(new Error('ORA-03113'));
    await expect(readOracleDefinition(failed, 'APP', 'T', 'TABLE')).rejects.toThrow('ORA-03113');
    expect(failed).toHaveBeenCalledTimes(1);
  });
  it('does not invent a table if metadata is unavailable', () => {
    expect(() => renderTableDdl('APP', 'T', [], [], [])).toThrow('No visible column metadata');
  });
});
