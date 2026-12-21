import { localStore, newId } from './db';
import type { Store } from './types';

let store: Store = localStore;

/** 지금 쓰는 저장소. 기본은 이 컴퓨터(IndexedDB). */
export const getStore = (): Store => store;
export const setStore = (s: Store): void => { store = s; };
export { newId };
