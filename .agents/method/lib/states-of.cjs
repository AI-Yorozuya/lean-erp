'use strict';
// 一種資料的狀態：狀態欄位的選項
const statesOf = d => (d.states && d.states.length) ? d.states : (((d.fields || []).find(f => f && f.state) || {}).options || []);
