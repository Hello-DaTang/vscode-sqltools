import { IBaseQueries, ContextValue, NSDatabase} from '@sqltools/types';
import queryFactory from '@sqltools/base-driver/dist/lib/factory';

function literal(value: string) {
  return "'" + value.replace(/'/g, "''") + "'";
}
function identifier(value: string) {
  return '"' + value.replace(/"/g, '""') + '"';
}
function escapeTableName(table: Partial<NSDatabase.ITable>) {
  return [table.schema || table.catalog, table.label].filter(Boolean).map(identifier).join('.');
}
function ownerFilter(owner: string) {
  return owner ? ' AND t.owner = ' + literal(owner) : '';
}

const describeTable: IBaseQueries['describeTable'] = queryFactory`
SELECT * from SYS.ALL_TAB_COLUMNS t
 WHERE t.TABLE_NAME = ${p => literal(p.label)}
 ${p => ownerFilter(p.schema || p.catalog)}
 ORDER BY t.COLUMN_NAME
`;

const fetchColumns: IBaseQueries['fetchColumns'] = queryFactory`
select t.COLUMN_NAME as "label",
       '${ContextValue.COLUMN}' as "type",
       t.TABLE_NAME as "table",
       t.DATA_TYPE as "dataType",
       t.DATA_LENGTH as "size",
       t.owner as "schema",
       SYS_CONTEXT ('USERENV', 'DB_NAME') as "database",
       t.DATA_DEFAULT as "defaultValue",
       t.owner as "catalog",
       t.NULLABLE    as "isNullable",
       upper(t.DATA_TYPE || 
         decode(t.DATA_LENGTH,null,'',
           '(' || t.DATA_LENGTH || decode(t.DATA_PRECISION,null,'', 
                                          ',' || t.DATA_PRECISION) || ')')) as "detail",
       0 as "isPk",
       0 as "isFk"
  from SYS.ALL_TAB_COLUMNS t 
 WHERE t.TABLE_NAME = ${p => literal(p.label)}
 ${p => ownerFilter(p.schema || p.catalog)}
 order by
   t.TABLE_NAME, 
   t.COLUMN_ID
`;

const fetchRecords: IBaseQueries['fetchRecords'] = queryFactory`
SELECT * FROM
  (SELECT ROWNUM NO,t.*
     FROM ${p => escapeTableName(p.table)} t)t
 WHERE t.NO > ${p => p.offset || 0}
   AND t.NO <= ${p => p.offset || 0} + ${p => p.limit || 50};
`;

const countRecords: IBaseQueries['countRecords'] = queryFactory`
SELECT count(1) AS "total"
FROM ${p => escapeTableName(p.table)};
`;


const fetchSchemas: IBaseQueries['fetchSchemas'] = queryFactory`
select username as "label",
       username as "schema",
       username as "catalog",
       '${ContextValue.SCHEMA}' as "type",
       'group-by-ref-type' as "iconId",
       SYS_CONTEXT('USERENV', 'DB_NAME') as "database"
  from SYS.ALL_USERS
 order by decode(username, user, 0, 1), username
`;

const fetchTables: IBaseQueries['fetchTables'] = queryFactory`
select t.table_name as "label",
       '${ContextValue.TABLE}' as "type",
       t.owner as "schema",
       SYS_CONTEXT ('USERENV', 'DB_NAME') as "database",
       t.owner as "catalog",
       0 as "isView"
  FROM SYS.ALL_TABLES t
 where 1 = 1
 ${p => ownerFilter(p.schema || p.label)}
 order by
 decode(t.owner,user,0,1),
 t.table_name
`;
const fetchViews: IBaseQueries['fetchTables'] = queryFactory`
select t.view_name as "label",
       '${ContextValue.VIEW}' as "type",
       t.owner as "schema",
       SYS_CONTEXT ('USERENV', 'DB_NAME') as "database",
       t.owner as "catalog",
       1 as "isView"
  FROM SYS.ALL_VIEWS t
 where 1 = 1
 ${p => ownerFilter(p.schema || p.label)}
 order by
 decode(t.owner,user,0,1),
 t.view_name
`;

const searchTables: IBaseQueries['searchTables'] = queryFactory`
select  t.label        "label",
        t.type         "type",
        t.isView       "isView",
        t.description  "description",
        t.schema       "schema",
        t.database     "database",
        t.catalog      "catalog",
        t.detail       "detail"
from( select t.*
       from(
            select  t.table_name as                       label,
                    '${ContextValue.TABLE}' as            type,
                    0 as                                  isView,
                    'table' as                            description,
                    t.owner as                            schema,
                    SYS_CONTEXT ('USERENV', 'DB_NAME') as database,
                    t.owner as                               catalog,
                    t.owner || '.' || t.table_name as     detail
              from SYS.ALL_TABLES t
              where t.owner = user
            union all
            select  t.view_name as                        label,
                    '${ContextValue.VIEW}' as             type,
                    1 as                                  isView,
                    'view' as                             description,
                    t.owner as                            schema,
                    SYS_CONTEXT ('USERENV', 'DB_NAME') as database,
                    t.owner as catalog,
                    t.owner || '.' || t.view_name as      detail
              from SYS.ALL_VIEWS t
              where t.owner = user
            union all
            select  t.table_name as                       label,
                    '${ContextValue.TABLE}' as            type,
                    0 as                                  isView,
                    'table' as                            description,
                    t.owner as                            schema,
                    SYS_CONTEXT ('USERENV', 'DB_NAME') as database,
                    t.owner as                               catalog,
                    t.owner || '.' || t.table_name as     detail
              from SYS.ALL_TABLES t
              where t.owner <> user
            union all
            select  t.view_name as                        label,
                    '${ContextValue.VIEW}' as             type,
                    1 as                                  isView,
                    'view' as                             description,
                    t.owner as                            schema,
                    SYS_CONTEXT ('USERENV', 'DB_NAME') as database,
                    t.owner as catalog,
                    t.owner || '.' || t.view_name as      detail
              from SYS.ALL_VIEWS t
              where t.owner <> user
            ) t
    where 1 = 1
    ${p => p.search ? `AND (
      lower(t.label) LIKE ${literal(p.search.toLowerCase() + '%')}
      OR lower(t.schema || '.' || t.label) LIKE ${literal(p.search.toLowerCase() + '%')}
    )` : ''}
  )t
  where rownum <= ${p => p.limit || 1500}

`;
const searchColumns: IBaseQueries['searchColumns'] = queryFactory`
select t.*
  from(select t.COLUMN_NAME as "label",
              '${ContextValue.COLUMN}' as "type",
              t.TABLE_NAME as "table",
              t.DATA_TYPE as "dataType",
              t.DATA_LENGTH as "size",
              t.owner as "schema",
              SYS_CONTEXT ('USERENV', 'DB_NAME') as "database",
              t.owner as "catalog",
              t.DATA_DEFAULT as "defaultValue",
              t.NULLABLE    as "isNullable",
              upper(t.DATA_TYPE || 
              decode(t.DATA_LENGTH,null,'',
                    '(' || t.DATA_LENGTH || decode(t.DATA_PRECISION,null,'', 
                                                  ',' || t.DATA_PRECISION) || ')')) as "detail",
              0 as "isPk",
              0 as "isFk"
         from SYS.ALL_TAB_COLUMNS t
        where 1 = 1 
          ${p => (p.tables || []).some(t => !!t.label)
          ? 'AND (' + p.tables.filter(t => !!t.label).map(t =>
              '(LOWER(t.TABLE_NAME) = ' + literal(t.label.toLowerCase()) +
              (t.schema || t.catalog ? ' AND LOWER(t.owner) = ' + literal((t.schema || t.catalog).toLowerCase()) : '') + ')'
            ).join(' OR ') + ')'
          : ''
          }
         ${p => p.search
          ? `AND (
          lower(t.TABLE_NAME || '.' || t.COLUMN_NAME) LIKE ${literal(p.search.toLowerCase() + '%')}
          OR lower(t.owner || '.' || t.TABLE_NAME) LIKE ${literal(p.search.toLowerCase() + '%')}
          OR lower(t.COLUMN_NAME) LIKE ${literal(p.search.toLowerCase() + '%')}
          )`
          : ''
          }
        order by
        decode(t.owner,user,0,1),
        t.TABLE_NAME, 
        t.COLUMN_ID)t
where rownum <= ${p => p.limit || 1500}
`;

export default {
  fetchSchemas,
  describeTable,
  countRecords,
  fetchColumns,
  fetchRecords,
  fetchTables,
  fetchViews,
  searchTables,
  searchColumns
}
