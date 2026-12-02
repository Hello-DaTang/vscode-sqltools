// Reconstruct logical DDL from accessible dictionary rows when Oracle's
// DBMS_METADATA package is unavailable in a read-only database.
type ReadRows = <T>(sql: string, binds: Record<string, string>) => Promise<T[]>;

export interface DdlColumn {
  COLUMN_NAME: string;
  DATA_TYPE: string;
  DATA_TYPE_OWNER: string | null;
  DATA_LENGTH: number | string;
  CHAR_LENGTH: number | string;
  CHAR_USED: string | null;
  DATA_PRECISION: number | string | null;
  DATA_SCALE: number | string | null;
  NULLABLE: string;
  DATA_DEFAULT: string | null;
  DEFAULT_ON_NULL: string;
  VIRTUAL_COLUMN: string;
  IDENTITY_COLUMN: string;
  HIDDEN_COLUMN: string;
}
export interface DdlConstraint {
  CONSTRAINT_NAME: string;
  CONSTRAINT_TYPE: string;
  SEARCH_CONDITION: string | null;
  STATUS: string;
  VALIDATED: string;
  DEFERRABLE: string;
  DEFERRED: string;
  DELETE_RULE: string;
}
export interface DdlKeyColumn {
  CONSTRAINT_NAME: string;
  COLUMN_NAME: string;
  REFERENCED_OWNER: string | null;
  REFERENCED_TABLE: string | null;
  REFERENCED_COLUMN: string | null;
}
interface Identity {
  COLUMN_NAME: string;
  GENERATION_TYPE: string;
}
const quote = (name: string) => '"' + name.replace(/"/g, '""') + '"';
const qualified = (owner: string, name: string) => quote(owner) + '.' + quote(name);
const comment = (s: string) => s.replace(/[\r\n]+/g, ' ');

export function columnType(c: DdlColumn): string {
  if (c.DATA_TYPE_OWNER) return qualified(c.DATA_TYPE_OWNER, c.DATA_TYPE);
  switch (c.DATA_TYPE) {
    case 'VARCHAR2':
    case 'CHAR':
      return c.DATA_TYPE + '(' + (c.CHAR_USED === 'C' ? c.CHAR_LENGTH + ' CHAR' : c.DATA_LENGTH + ' BYTE') + ')';
    case 'NCHAR':
    case 'NVARCHAR2':
      return c.DATA_TYPE + '(' + c.CHAR_LENGTH + ')';
    case 'RAW':
    case 'UROWID':
      return c.DATA_TYPE + '(' + c.DATA_LENGTH + ')';
    case 'NUMBER':
      if (c.DATA_PRECISION == null && c.DATA_SCALE == null) return 'NUMBER';
      if (c.DATA_SCALE == null) return 'NUMBER(' + c.DATA_PRECISION + ')';
      return 'NUMBER(' + (c.DATA_PRECISION == null ? '*' : c.DATA_PRECISION) + ',' + c.DATA_SCALE + ')';
    case 'FLOAT':
      return c.DATA_PRECISION == null ? 'FLOAT' : 'FLOAT(' + c.DATA_PRECISION + ')';
    default:
      return c.DATA_TYPE;
  }
}

export function renderTableDdl(owner: string, name: string, columns: DdlColumn[], constraints: DdlConstraint[], keyColumns: DdlKeyColumn[], identities: Identity[] = []): string {
  if (!columns.length) throw new Error('No visible column metadata for ' + qualified(owner, name));
  const warnings: string[] = [];
  const definitions = columns.map(c => {
    let line = quote(c.COLUMN_NAME) + ' ' + columnType(c);
    const expression = c.DATA_DEFAULT?.trim();
    if (c.VIRTUAL_COLUMN === 'YES') {
      if (!expression) throw new Error('Virtual column expression unavailable: ' + c.COLUMN_NAME);
      line += ' GENERATED ALWAYS AS (' + expression + ') VIRTUAL';
    } else if (c.IDENTITY_COLUMN === 'YES') {
      const identity = identities.find(i => i.COLUMN_NAME === c.COLUMN_NAME);
      if (!identity) throw new Error('Identity column metadata unavailable: ' + c.COLUMN_NAME);
      const generation = identity.GENERATION_TYPE === 'BY DEFAULT' && c.DEFAULT_ON_NULL === 'YES'
        ? 'BY DEFAULT ON NULL' : identity.GENERATION_TYPE;
      line += ' GENERATED ' + generation + ' AS IDENTITY';
    } else if (expression) {
      line += ' DEFAULT' + (c.DEFAULT_ON_NULL === 'YES' ? ' ON NULL ' : ' ') + expression;
    }
    if (c.HIDDEN_COLUMN === 'YES') line += ' INVISIBLE';
    // Simple NOT NULL constraints are represented below when their original
    // condition is visible. Otherwise retain the column's nullable flag.
    const notNull = constraints.some(k => k.CONSTRAINT_TYPE === 'C' &&
      k.STATUS === 'ENABLED' && k.SEARCH_CONDITION?.trim() === quote(c.COLUMN_NAME) + ' IS NOT NULL');
    if (c.NULLABLE === 'N' && !notNull && c.IDENTITY_COLUMN !== 'YES') line += ' NOT NULL';
    return line;
  });
  for (const k of constraints) {
    const keys = keyColumns.filter(c => c.CONSTRAINT_NAME === k.CONSTRAINT_NAME);
    const list = keys.map(c => quote(c.COLUMN_NAME)).join(', ');
    let clause: string;
    switch (k.CONSTRAINT_TYPE) {
      case 'P':
      case 'U':
        if (!keys.length) { warnings.push('Key columns unavailable: ' + comment(k.CONSTRAINT_NAME)); continue; }
        clause = (k.CONSTRAINT_TYPE === 'P' ? 'PRIMARY KEY' : 'UNIQUE') + ' (' + list + ')';
        break;
      case 'R':
        if (!keys.length || keys.some(c => !c.REFERENCED_OWNER || !c.REFERENCED_TABLE || !c.REFERENCED_COLUMN)) {
          warnings.push('Referenced key metadata unavailable: ' + comment(k.CONSTRAINT_NAME));
          continue;
        }
        clause = 'FOREIGN KEY (' + list + ') REFERENCES ' + qualified(keys[0].REFERENCED_OWNER, keys[0].REFERENCED_TABLE) +
          ' (' + keys.map(c => quote(c.REFERENCED_COLUMN)).join(', ') + ')';
        if (k.DELETE_RULE === 'CASCADE' || k.DELETE_RULE === 'SET NULL') clause += ' ON DELETE ' + k.DELETE_RULE;
        break;
      case 'C':
        if (!k.SEARCH_CONDITION?.trim()) { warnings.push('Check expression unavailable: ' + comment(k.CONSTRAINT_NAME)); continue; }
        clause = 'CHECK (' + k.SEARCH_CONDITION.trim() + ')';
        break;
      default:
        continue;
    }
    if (k.DEFERRABLE === 'DEFERRABLE') clause += ' DEFERRABLE INITIALLY ' + (k.DEFERRED === 'DEFERRED' ? 'DEFERRED' : 'IMMEDIATE');
    clause += k.STATUS === 'DISABLED' ? ' DISABLE' : ' ENABLE';
    if (k.VALIDATED === 'NOT VALIDATED') clause += ' NOVALIDATE';
    definitions.push('CONSTRAINT ' + quote(k.CONSTRAINT_NAME) + ' ' + clause);
  }
  return [
    '-- Reconstructed logical DDL (DBMS_METADATA unavailable).',
    '-- Not a complete export: storage, partitioning, identity options, indexes, grants, triggers and other physical/object options are omitted.',
    ...warnings.map(w => '-- ' + w),
    'CREATE TABLE ' + qualified(owner, name) + ' (\n    ' + definitions.join(',\n    ') + '\n);',
  ].join('\n');
}

export async function readOracleDefinition(read: ReadRows, owner: string, name: string, objectType: string): Promise<string> {
  const binds = { owner, name };
  try {
    const rows = await read<{ DDL: string }>('SELECT SYS.DBMS_METADATA.GET_DDL(:objectType, :name, :owner) AS DDL FROM SYS.DUAL', { ...binds, objectType });
    return rows[0]?.DDL || '';
  } catch (error) {
    // Only fall back on known dictionary access failures, not network or SQL errors.
    const code = error?.errorNum;
    const message = String(error?.message || error);
    if (!([16000, 31603, 1031].includes(code) || /ORA-(16000|31603|01031)\b/.test(message))) throw error;
    if (objectType !== 'TABLE' && objectType !== 'VIEW') throw error;
  }
  if (objectType === 'VIEW') {
    const rows = await read<{ TEXT: string }>('SELECT TEXT FROM SYS.ALL_VIEWS WHERE OWNER = :owner AND VIEW_NAME = :name', binds);
    if (!rows[0]?.TEXT) throw new Error('View definition unavailable: ' + qualified(owner, name));
    return '-- Reconstructed view DDL; original view options and explicit aliases may be omitted.\nCREATE VIEW ' + qualified(owner, name) + ' AS\n' + rows[0].TEXT.trim().replace(/;\s*$/, '') + ';';
  }
  const columns = await read<DdlColumn>(
    'SELECT COLUMN_NAME, DATA_TYPE, DATA_TYPE_OWNER, DATA_LENGTH, CHAR_LENGTH, CHAR_USED, DATA_PRECISION, DATA_SCALE, NULLABLE, DATA_DEFAULT, DEFAULT_ON_NULL, VIRTUAL_COLUMN, IDENTITY_COLUMN, HIDDEN_COLUMN FROM SYS.ALL_TAB_COLS WHERE OWNER = :owner AND TABLE_NAME = :name AND (HIDDEN_COLUMN = \'NO\' OR USER_GENERATED = \'YES\') ORDER BY INTERNAL_COLUMN_ID', binds);
  const constraints = await read<DdlConstraint>(
    'SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE, SEARCH_CONDITION, STATUS, VALIDATED, DEFERRABLE, DEFERRED, DELETE_RULE FROM SYS.ALL_CONSTRAINTS WHERE OWNER = :owner AND TABLE_NAME = :name AND CONSTRAINT_TYPE IN (\'P\', \'U\', \'R\', \'C\') ORDER BY CONSTRAINT_NAME', binds);
  const keys = await read<DdlKeyColumn>(
    'SELECT k.CONSTRAINT_NAME, c.COLUMN_NAME, r.OWNER AS REFERENCED_OWNER, r.TABLE_NAME AS REFERENCED_TABLE, rc.COLUMN_NAME AS REFERENCED_COLUMN FROM SYS.ALL_CONSTRAINTS k JOIN SYS.ALL_CONS_COLUMNS c ON c.OWNER = k.OWNER AND c.CONSTRAINT_NAME = k.CONSTRAINT_NAME LEFT JOIN SYS.ALL_CONSTRAINTS r ON r.OWNER = k.R_OWNER AND r.CONSTRAINT_NAME = k.R_CONSTRAINT_NAME LEFT JOIN SYS.ALL_CONS_COLUMNS rc ON rc.OWNER = r.OWNER AND rc.CONSTRAINT_NAME = r.CONSTRAINT_NAME AND rc.POSITION = c.POSITION WHERE k.OWNER = :owner AND k.TABLE_NAME = :name AND k.CONSTRAINT_TYPE IN (\'P\', \'U\', \'R\') ORDER BY k.CONSTRAINT_NAME, c.POSITION', binds);
  const identities = columns.some(c => c.IDENTITY_COLUMN === 'YES')
    ? await read<Identity>('SELECT COLUMN_NAME, GENERATION_TYPE FROM SYS.ALL_TAB_IDENTITY_COLS WHERE OWNER = :owner AND TABLE_NAME = :name', binds)
    : [];
  return renderTableDdl(owner, name, columns, constraints, keys, identities);
}
