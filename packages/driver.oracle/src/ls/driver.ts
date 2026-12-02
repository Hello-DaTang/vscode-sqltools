import type OracleDBLib from 'oracledb';
import { buildConnectionString } from '../connection-string';
import AbstractDriver from '@sqltools/base-driver';
import queries from './queries';
import { IConnectionDriver, MConnectionExplorer, NSDatabase, ContextValue, Arg0, IQueryOptions, IExpectedResult } from '@sqltools/types';
import parse from './parser';
import { v4 as generateId } from 'uuid';
import {Oracle_Diagnosis_Path} from '../constants';
import fs from 'fs';
import {performance} from 'perf_hooks'

const toBool = (v: any) => v && (v.toString() === '1' || v.toString().toLowerCase() === 'true' || v.toString().toLowerCase() === 'yes');

interface OracleEditColumn { name: string; type: string; identity: string; pk: string | null; hidden: string; virtual: string; }

export interface PoolConfig{
  // 
  connectType?: 'serviceName' | 'sid';
  autoCommit?: boolean;
  lowerCase?: boolean; //lowcase for completion
  macroFile?: string; //file configured for macro substitution
  thickMode?: boolean;
  limitPrefetchRows?: boolean;
  privilege?: string;
  pool?: boolean;
}


export default class OracleDriver extends AbstractDriver<OracleDBLib.Connection, PoolConfig> implements IConnectionDriver {

  /**
   * If you driver depends on node packages, list it below on `deps` prop.
   * It will be installed automatically on first use of your driver.
   */
  public readonly deps: typeof AbstractDriver.prototype['deps'] = [{
    type: AbstractDriver.CONSTANTS.DEPENDENCY_PACKAGE,
    name: 'oracledb',
    version: '6.10.0',
  }];


  queries = queries;
  autoCommit = false;
  lowerCase = false;
  macroFile = '';
  maxRows = 0;
  privilege = 'Normal';
  /** if you need to require your lib in runtime and then
   * use `this.lib.methodName()` anywhere and vscode will take care of the dependencies
   * to be installed on a cache folder
   **/
  private get lib(): typeof OracleDBLib {
    const oracledb = this.requireDep('oracledb');
    oracledb.fetchAsString = [oracledb.DATE, oracledb.CLOB, oracledb.NUMBER];
    return oracledb;
  }

  public async open(): Promise<OracleDBLib.Connection> {
    if (!this.connection) {
      const options = this.credentials.oracleOptions || {};
      this.autoCommit = options.autoCommit || false;
      this.lowerCase = options.lowerCase || false;
      this.maxRows = options.limitPrefetchRows ? this.credentials.previewLimit : 0;
      this.privilege = options.privilege || 'Normal';
      this.connection = (async () => {
        // The dependency is loaded only after SQLTools has checked/installed it.
        const lib = this.lib;
        if (options.thickMode) lib.initOracleClient();
        const connection = await lib.getConnection({
          user: this.credentials.username,
          password: this.credentials.password,
          connectString: buildConnectionString(this.credentials),
          ...(this.privilege !== 'Normal' ? { privilege: lib[this.privilege] } : {}),
        });
        try {
          await connection.ping();
          return connection;
        } catch (error) {
          await connection.close();
          throw error;
        }
      })();
      try {
        return await this.connection;
      } catch (error) {
        this.connection = null;
        throw error;
      }
    }
    return this.connection;
  }

  public async close(): Promise<void> {
    const pending = this.connection;
    this.connection = null;
    if (pending) {
      const connection = await pending;
      await connection.close();
    }
  }

  public calTime(str:string){
    let date:Date = new Date();
    this.log.info(str + date.toLocaleTimeString());
  }

  private queryTail: Promise<void> = Promise.resolve();

  public query: (typeof AbstractDriver)['prototype']['query'] = async (query, opt = {}) => {
    const run = () => this.open().then(async (conn): Promise<NSDatabase.IResult[]> => {
      const { requestId } = opt;
      return new Promise(async (resolve) => {
          let currentQuery:string;
          let resultsAgg: NSDatabase.IResult[] = [];
          const messages = [];
          let row = 1, column = 1;
          try{
            // if (err) return reject(err);
            // this.calTime("before parse");
            const parseQueries = parse(query.toString());
            // this.calTime("after parse");
            const queries = parseQueries.queries;
            const isSelectQueries = parseQueries.isSelectQueries;
            const rows = parseQueries.rows;
            const columns = parseQueries.columns;
            let binds = {};
            let options = {
              outFormat: this.lib.OUT_FORMAT_OBJECT,   // query result format
              dmlRowCounts: true,                      //the number of rows affected by each input row
              autoCommit: this.autoCommit,   //control autocommit
              maxRows: this.maxRows
            };
            // conn.execute(`ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,'`);
            let rowsAffectedAll: number = 0;
            let selectQueryNum: number = 0;
            let DbmsOut: string = '';
            // enable dbms_output
            await conn.execute(`
              BEGIN
                SYS.DBMS_OUTPUT.ENABLE(NULL);
              END;`);

              
            let executeCost = 0;

            for (var i =0;i<queries.length;i++) {
              let q = queries[i];
              // console.log(q);
              currentQuery = q;
              row = rows[i];
              column = columns[i];
              
              let startTime = performance.now();
              let res: any = await conn.execute(q,binds,options) || [];
              let endTime = performance.now();

              executeCost += (endTime - startTime);
              if (res.rowsAffected) {
                rowsAffectedAll += res.rowsAffected;
              }

              if(Array.isArray(res.metaData) || isSelectQueries[i]){
                selectQueryNum += 1;
              }

              if(Array.isArray(res.metaData) || isSelectQueries[i]){
                resultsAgg.push(<NSDatabase.IResult>{
                  requestId,
                  resultId: generateId(),
                  connId: this.getId(),
                  cols: Array.isArray(res.metaData) ? res.metaData.map(column => column.name) : (res.rows?.length ? Object.keys(res.rows[0]) : []),
                  messages,
                  query: q,
                  results: res.rows,
                });
              }
            }
            // this.calTime("after execute");
            // DBMS_OUTPUT
            let result;
            do {
              result = await conn.execute(
                `BEGIN
                  SYS.DBMS_OUTPUT.GET_LINE(:ln, :st);
                  END;`,
                  { ln: { dir: this.lib.BIND_OUT, type: this.lib.STRING, maxSize: 32767 },
                    st: { dir: this.lib.BIND_OUT, type: this.lib.NUMBER }
                  }
              );
              if ((result.outBinds as { st: number; ln: string }).st === 0)
                DbmsOut += ((result.outBinds as { ln: string }).ln + "\n") ;
            } while ((result.outBinds as { st: number }).st === 0);
            
            if(DbmsOut.length > 0){
              let DbmsOuta = DbmsOut;
              DbmsOuta = '\n-----------------------DBMS_OUTPUT START-----------------------\n' + DbmsOuta;
              DbmsOuta = DbmsOuta + '-----------------------DBMS_OUTPUT END-----------------------';
              this.log.info(DbmsOuta);
            }
            this.log.info(`cost :${executeCost.toFixed(2)}ms`);

            if((rowsAffectedAll>0) || (selectQueryNum < queries.length) || (DbmsOut.length > 0)){
              let executeTime = new Date();
              resultsAgg.push(<NSDatabase.IResult>{
                requestId,
                resultId: generateId(),
                connId: this.getId(),
                cols: ['executeTime', 'rowsAffted', 'DBMS_OUTPUT',],
                messages,
                query: 'summary',
                results: [{'rowsAffted':rowsAffectedAll+' rows were affected','DBMS_OUTPUT':DbmsOut,'executeTime':executeTime.toLocaleTimeString()}],
              });
            }
            messages.push(query.toString());
            fs.writeFileSync(Oracle_Diagnosis_Path,JSON.stringify({"state":"0","query":query.toString()}));
            return resolve(resultsAgg);
          }catch(err){
            console.log(currentQuery);
            console.log(err);
            for(var i=0;currentQuery && i<(err.offset || 0);i++){
              ++column;
              if(currentQuery[i] == '\n'){
                ++row;
                column = 1;
              }
            }
            messages.push(err.message+'\n'+'intra-block-posi:('+row+','+column+')');
            resultsAgg.push(<NSDatabase.IResult>{
              requestId,
              resultId: generateId(),
              connId: this.getId(),
              cols: [],
              messages,
              error: true,
              rawError: err,
              query: currentQuery,
              results: [],
            });
            let data = JSON.stringify({"state":"0","query":query.toString(),"currentQuery":currentQuery,"message":err.message,"row":row-1,'column':column-1, "offset":err.offset});
            fs.writeFileSync(Oracle_Diagnosis_Path,data);
            return resolve(resultsAgg);
          }
      });
    });
    const result = this.queryTail.then(run);
    this.queryTail = result.then(() => undefined, () => undefined);
    return result;
  }

  /** if you need a different way to test your connection, you can set it here.
   * Otherwise by default we open and close the connection only
   */
  // Metadata and identifiers are resolved by the driver, never by the result grid.
  private async editMetadata(table: NSDatabase.ITable) {
    if (!table.schema || String(table.type) !== ContextValue.TABLE) return [];
    const literal = (value: string) => "'" + value.replace(/'/g, "''") + "'";
    return this.queryResults<OracleEditColumn, IExpectedResult<OracleEditColumn>>(`
      SELECT c.column_name AS "name", c.data_type AS "type", c.identity_column AS "identity", c.hidden_column AS "hidden", c.virtual_column AS "virtual", p.position AS "pk"
        FROM SYS.ALL_TAB_COLS c
        LEFT JOIN (
          SELECT cc.owner, cc.table_name, cc.column_name, cc.position
          FROM SYS.ALL_CONSTRAINTS k JOIN SYS.ALL_CONS_COLUMNS cc
            ON cc.owner=k.owner AND cc.constraint_name=k.constraint_name
          WHERE k.constraint_type='P' AND k.status='ENABLED' AND k.validated='VALIDATED'
        ) p ON p.owner=c.owner AND p.table_name=c.table_name AND p.column_name=c.column_name
       WHERE c.owner=${literal(table.schema)} AND c.table_name=${literal(table.label)}
         AND ((c.hidden_column='NO' AND c.virtual_column='NO') OR p.position IS NOT NULL)`);
  }

  private editableType(type: string) {
    return ['VARCHAR2', 'NVARCHAR2', 'CHAR', 'NCHAR', 'NUMBER'].includes(type);
  }

  private editBind(value: any, type: string): string | number | null {
    if (value === null || value === '') return null;
    if (type === 'NUMBER') {
      const text = String(value);
      if (!/^[+-]?\\d+$/.test(text) || !Number.isSafeInteger(Number(text))) throw new Error('Only safely representable integer NUMBER values are supported by cell editing.');
      return Number(text);
    }
    if (typeof value !== 'string') throw new Error('Only text and integer values can be edited.');
    return value;
  }

  public async showRecords(table: NSDatabase.ITable, opt: IQueryOptions & { limit: number; page?: number }) {
    const results = await super.showRecords(table, opt);
    const result = results[0];
    if (result && !result.error && result.queryType === 'showRecords') {
      try {
        const columns = await this.editMetadata(table);
        const keys = columns.filter(c => c.pk != null);
        // The inherited Oracle preview adds a synthetic NO column. Never use it as an identifier.
        if (keys.length && keys.every(c => c.hidden === 'NO' && c.virtual === 'NO' && c.name !== 'NO' && this.editableType(c.type) && result.cols.includes(c.name))) {
          result.editableColumns = columns.filter(c => c.pk == null && c.hidden === 'NO' && c.virtual === 'NO' && c.identity !== 'YES' && c.name !== 'NO' && this.editableType(c.type) && result.cols.includes(c.name)).map(c => c.name);
        }
      } catch (error) {
        this.log.warn('Table is read-only: editing metadata unavailable: %O', error);
      }
    }
    return results;
  }

  public async updateTableCell(table: NSDatabase.ITable, row: Record<string, any>, column: string, value: string | null) {
    const columns = await this.editMetadata(table);
    const keys = columns.filter(c => c.pk != null);
    const target = columns.find(c => c.name === column);
    if (!keys.length || keys.some(c => c.hidden !== 'NO' || c.virtual !== 'NO' || c.name === 'NO' || !this.editableType(c.type)) || !target || target.hidden !== 'NO' || target.virtual !== 'NO' || target.pk != null || target.identity === 'YES' || column === 'NO' || !this.editableType(target.type)) {
      throw new Error('This table or column cannot be edited safely.');
    }
    const quote = (name: string) => '"' + name.replace(/"/g, '""') + '"';
    const binds: Record<string, string | number | null> = { newValue: this.editBind(value, target.type), oldValue: this.editBind(row[column], target.type) };
    const predicates = keys.map((key, index) => {
      const bound = this.editBind(row[key.name], key.type);
      if (bound === null) throw new Error('Primary key value is unavailable.');
      binds['pk' + index] = bound;
      return quote(key.name) + ' = :pk' + index;
    });
    predicates.push('(' + quote(column) + ' = :oldValue OR (' + quote(column) + ' IS NULL AND :oldValue IS NULL))');
    const sql = 'UPDATE ' + quote(table.schema) + '.' + quote(table.label) + ' SET ' + quote(column) + ' = :newValue WHERE ' + predicates.join(' AND ');
    // Use a dedicated session so committing a grid edit cannot commit a user's pending SQL transaction.
    const lib = this.lib;
    const connection = await lib.getConnection({
      user: this.credentials.username, password: this.credentials.password,
      connectString: buildConnectionString(this.credentials),
      ...(this.privilege !== 'Normal' ? { privilege: lib[this.privilege] } : {}),
    });
    try {
      const result = await connection.execute(sql, binds, { autoCommit: false });
      if (result.rowsAffected !== 1) throw new Error('The row changed or is no longer unique. No changes were committed.');
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      await connection.close();
    }
  }

  // Each section is an independent result so a restricted DDL/metadata view does not hide the other sections.
  public async describeTable(table: NSDatabase.ITable, opt: IQueryOptions) {
    const owner = table.schema;
    const name = table.label;
    const literal = (value: string) => "'" + value.replace(/'/g, "''") + "'";
    const filter = (alias: string) => `${alias}.owner = ${literal(owner)} AND ${alias}.table_name = ${literal(name)}`;
    const objectType = String(table.type) === ContextValue.VIEW ? 'VIEW' : 'TABLE';
    const sections: { section: NSDatabase.IResult['section']; sql: string }[] = [
      { section: 'columns', sql: `SELECT c.column_id AS "Position", c.column_name AS "Column", c.data_type AS "Type", c.data_length AS "Length", c.data_precision AS "Precision", c.data_scale AS "Scale", c.nullable AS "Nullable", c.data_default AS "Default", m.comments AS "Comment" FROM SYS.ALL_TAB_COLUMNS c LEFT JOIN SYS.ALL_COL_COMMENTS m ON m.owner=c.owner AND m.table_name=c.table_name AND m.column_name=c.column_name WHERE ${filter('c')} ORDER BY c.column_id` },
      { section: 'ddl', sql: `SELECT SYS.DBMS_METADATA.GET_DDL('${objectType}', ${literal(name)}, ${literal(owner)}) AS "DDL" FROM SYS.DUAL` },
      { section: 'indexes', sql: `SELECT i.index_name AS "Index", i.uniqueness AS "Uniqueness", i.index_type AS "Type", i.status AS "Status", c.column_position AS "Position", c.column_name AS "Column", c.descend AS "Order" FROM SYS.ALL_INDEXES i LEFT JOIN SYS.ALL_IND_COLUMNS c ON c.index_owner=i.owner AND c.index_name=i.index_name WHERE i.table_owner=${literal(owner)} AND i.table_name=${literal(name)} ORDER BY i.index_name, c.column_position` },
      { section: 'keys', sql: `SELECT k.constraint_name AS "Key", CASE k.constraint_type WHEN 'P' THEN 'PRIMARY KEY' WHEN 'U' THEN 'UNIQUE' WHEN 'R' THEN 'FOREIGN KEY' END AS "Type", c.position AS "Position", c.column_name AS "Column", k.r_owner AS "Referenced owner", k.r_constraint_name AS "Referenced key", k.status AS "Status" FROM SYS.ALL_CONSTRAINTS k LEFT JOIN SYS.ALL_CONS_COLUMNS c ON c.owner=k.owner AND c.constraint_name=k.constraint_name WHERE ${filter('k')} AND k.constraint_type IN ('P','U','R') ORDER BY k.constraint_name,c.position` },
      { section: 'constraints', sql: `SELECT k.constraint_name AS "Constraint", k.constraint_type AS "Type", k.status AS "Status", k.validated AS "Validated", k.search_condition AS "Condition" FROM SYS.ALL_CONSTRAINTS k WHERE ${filter('k')} ORDER BY k.constraint_name` },
    ];
    const results: NSDatabase.IResult[] = [];
    for (const { section, sql } of sections) {
      const result = await this.singleQuery(sql, opt);
      if (result) results.push({ ...result, section, label: section, queryType: 'describeTable', queryParams: table });
    }
    return results;
  }

  public async getDefinitionForItem({ item }: Arg0<IConnectionDriver['getDefinitionForItem']>) {
    const objectType = ({ [ContextValue.TABLE]: 'TABLE', [ContextValue.VIEW]: 'VIEW', [ContextValue.INDEX]: 'INDEX', [ContextValue.TRIGGER]: 'TRIGGER', [ContextValue.FUNCTION]: 'FUNCTION', [ContextValue.PROCEDURE]: 'PROCEDURE', [ContextValue.MATERIALIZED_VIEW]: 'MATERIALIZED_VIEW' })[item.type];
    if (!objectType || !item.schema) throw new Error('DDL is not available for this object.');
    const literal = (value: string) => "'" + value.replace(/'/g, "''") + "'";
    const rows = await this.queryResults<{ DDL: string }, IExpectedResult<{ DDL: string }>>(`SELECT SYS.DBMS_METADATA.GET_DDL('${objectType}', ${literal(item.label)}, ${literal(item.schema)}) AS "DDL" FROM SYS.DUAL`);
    return rows[0]?.DDL || '';
  }

  public async testConnection() {
    await this.checkDependencies();
    const connection = await this.open();
    await connection.execute('SELECT 1 FROM SYS.DUAL');
  }

  /**
   * This method is a helper to generate the connection explorer tree.
   * it gets the child items based on current item
   */
  public async getChildrenForItem({ item, parent }: Arg0<IConnectionDriver['getChildrenForItem']>) {
    switch (item.type) {
      case ContextValue.CONNECTION:
      case ContextValue.CONNECTED_CONNECTION:
        return this.queryResults(this.queries.fetchSchemas());
      case ContextValue.SCHEMA:
        return <MConnectionExplorer.IChildItem[]>[
          { label: 'Tables', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.TABLE },
          { label: 'Views', type: ContextValue.RESOURCE_GROUP, iconId: 'folder', childType: ContextValue.VIEW },
        ];
      case ContextValue.TABLE:
      case ContextValue.VIEW:
       return this.queryResults(this.queries.fetchColumns(item as NSDatabase.ITable)); 
      case ContextValue.RESOURCE_GROUP:
        return this.getChildrenForGroup({ item, parent });
    }
    return [];
  }

  /**
   * This method is a helper to generate the connection explorer tree.
   * It gets the child based on child types
   */
  private async getChildrenForGroup({ parent, item }: Arg0<IConnectionDriver['getChildrenForItem']>) {
    switch (item.childType) {
      case ContextValue.TABLE:
        return this.queryResults(this.queries.fetchTables(parent as NSDatabase.ISchema));
      case ContextValue.VIEW: 
        return this.queryResults(this.queries.fetchViews(parent as NSDatabase.ISchema));
    }
    return [];
  }
    /**
   * This method is a helper for intellisense and quick picks.
   */
  public async searchItems(itemType: ContextValue, search: string, extraParams: any = {}): Promise<NSDatabase.SearchableItem[]> {
    switch (itemType) {
      case ContextValue.TABLE:
      case ContextValue.VIEW:
        return this.queryResults(this.queries.searchTables({ search })).then(r => r.map(t => {
          if(this.lowerCase){
            t.label = t.label.toLowerCase();
          }
          t.isView = toBool(t.isView);
          return t;
        }));
      case ContextValue.COLUMN:
        return this.queryResults(this.queries.searchColumns({ search, ...extraParams })).then(r => r.map(c => {
          if(this.lowerCase){
            c.label = c.label.toLowerCase();
          }
          c.isPk = toBool(c.isPk);
          c.isFk = toBool(c.isFk);
          return c;
        }));
    }
  }

  public getStaticCompletions: IConnectionDriver['getStaticCompletions'] = async () => {
    return {};
  }
}
