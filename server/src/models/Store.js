import { createModel } from '../db/createModel.js';

const Store = createModel('Store');
export const StoreLog = createModel('StoreLog');
export const StoreWriteOff = createModel('StoreWriteOff');
export default Store;
