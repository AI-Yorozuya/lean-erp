'use strict';
const stRoles = [...new Set(ST.map(st => st.role))];
// 功能頁的兩個下拉：先「資料」再「誰」，跟表格分段的層次一樣（2026-10-08 使用者定）
const stDatas = DATA_ORDER.filter(d => ST.some(st => featureData(st) === d));
