export interface OracleEditColumn {
  name: string;
  type: string;
  identity: string;
  pk: string | null;
  hidden: string;
  virtual: string;
}

const editableType = (type: string) => ['VARCHAR2', 'NVARCHAR2', 'CHAR', 'NCHAR', 'NUMBER'].includes(type);
const visible = (c: OracleEditColumn) => c.hidden === 'NO' && c.virtual === 'NO';
const safeKey = (c: OracleEditColumn) => visible(c) && c.name !== 'NO' && editableType(c.type);
const safeTarget = (c: OracleEditColumn) => safeKey(c) && c.pk == null && c.identity !== 'YES';

export function editableColumns(columns: OracleEditColumn[], resultColumns: string[]) {
  const keys = columns.filter(c => c.pk != null);
  if (!keys.length || !keys.every(c => safeKey(c) && resultColumns.includes(c.name))) return [];
  return columns.filter(c => safeTarget(c) && resultColumns.includes(c.name)).map(c => c.name);
}

function bindValue(value: any, type: string): string | number | null {
  if (value === null || value === '') return null;
  if (type === 'NUMBER') {
    const text = String(value);
    if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
      throw new Error('Only safely representable integer NUMBER values are supported by cell editing.');
    }
    return Number(text);
  }
  if (typeof value !== 'string') throw new Error('Only text and integer values can be edited.');
  return value;
}

export function buildCellUpdate(table: { schema: string; label: string }, columns: OracleEditColumn[], row: Record<string, any>, column: string, value: string | null) {
  const keys = columns.filter(c => c.pk != null);
  const target = columns.find(c => c.name === column);
  if (!table.schema || !table.label || !keys.length || !keys.every(safeKey) || !target || !safeTarget(target)) {
    throw new Error('This table or column cannot be edited safely.');
  }
  const quote = (name: string) => '"' + name.replace(/"/g, '""') + '"';
  const binds: Record<string, string | number | null> = { newValue: bindValue(value, target.type), oldValue: bindValue(row[column], target.type) };
  const predicates = keys.map((key, index) => {
    const bound = bindValue(row[key.name], key.type);
    if (bound === null) throw new Error('Primary key value is unavailable.');
    binds['pk' + index] = bound;
    return quote(key.name) + ' = :pk' + index;
  });
  predicates.push('(' + quote(column) + ' = :oldValue OR (' + quote(column) + ' IS NULL AND :oldValue IS NULL))');
  return { sql: 'UPDATE ' + quote(table.schema) + '.' + quote(table.label) + ' SET ' + quote(column) + ' = :newValue WHERE ' + predicates.join(' AND '), binds };
}
