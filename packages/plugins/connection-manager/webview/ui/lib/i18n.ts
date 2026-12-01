// Display-only localization. Command IDs, SQL, form values and database names are unchanged.
export const isChinese = () => typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('zh');
export const t = (english: string, chinese: string) => isChinese() ? chinese : english;
