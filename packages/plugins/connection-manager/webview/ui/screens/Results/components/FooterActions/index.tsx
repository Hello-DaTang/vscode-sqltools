import { t } from '../../../../lib/i18n';
import React from 'react';
import styles from './styles.m.scss';
import Button from '../../../../components/Button';
import useContextAction, { openMessagesConsole } from '../../../Results/hooks/useContextAction';


const FooterActions = () => {
  const { openResults, reRunQuery, exportResults } = useContextAction();
  return (
    <footer className={styles.footer}>
      <Button onClick={openMessagesConsole}>{t('Console', '控制台')}</Button>
      <Button onClick={reRunQuery}>{t('Re-Run Query', '重新执行查询')}</Button>
      <Button onClick={exportResults}>{t('Export', '导出')}</Button>
      <Button onClick={openResults}>{t('Open', '打开')}</Button>
    </footer>
  );
};

export default FooterActions;
