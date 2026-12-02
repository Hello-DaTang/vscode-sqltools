import type OracleDBLib from 'oracledb';
import { buildConnectionString } from '../connection-string';
import AbstractDriver from '@sqltools/base-driver';
import queries from './queries';
import { IConnectionDriver, MConnectionExplorer, NSDatabase, ContextValue, Arg0 } from '@sqltools/types';
import parse from './parser';
import { v4 as generateId } from 'uuid';
import {Oracle_Diagnosis_Path} from '../constants';
import fs from 'fs';
import {performance} from 'perf_hooks'

const toBool = (v: any) => v && (v.toString() === '1' || v.toString().toLowerCase() === 'true' || v.toString().toLowerCase() === 'yes');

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
