import { t } from '../../../../lib/i18n';
import React from 'react';
import ErrorIcon from '../../../../components/Icons/ErrorIcon';
import { ResultsScreenState } from '../../interfaces';
import FooterActions from '../FooterActions';
import styles from './style.m.scss';

const QueryError = ({ messages }: Pick<ResultsScreenState['resultTabs'][number], 'messages'>) => {
  return (
    <div className={styles.container}>
      <ErrorIcon />
      <main>
        {t('Query with errors. Please, check the error below.', '查询失败，请查看下方错误信息。')}
        {messages.length && <pre style={{ whiteSpace: 'pre-wrap'}}>{messages.map(m => (m as any).message || m.toString()).join('\n')}</pre>}
      </main>
      <FooterActions />
    </div>
  );
}

export default QueryError;
