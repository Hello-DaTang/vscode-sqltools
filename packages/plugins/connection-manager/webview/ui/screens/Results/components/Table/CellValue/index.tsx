import React from 'react';
import styles from './style.m.scss';

export const CellValue = ({ value, isCode = false }) => {
  if (value === null) return <code className={styles.nullValue}>NULL</code>;
  if (typeof value === 'number')
    return <code className={styles.cellValue}>{value}</code>;
  if (value === true || value === false)
    return (
      <code className={styles[value.toString()]}>
        {value.toString().toUpperCase()}
      </code>
    );
  if (isCode) {
    return <code>{JSON.stringify(value)}</code>;
  }
  return <>{String(value)}</>;
};

export default CellValue;
