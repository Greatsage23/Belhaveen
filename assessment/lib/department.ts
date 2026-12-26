import type {Actor} from './domain';

export function requireClass(a:Actor,id:unknown){
  if(typeof id!=='string'||!a.classIds?.includes(id))throw Error('Select a class assigned to your department');
}
export function headAccess(a:Actor){
  if(a.role!=='headteacher')return null;
  return a.classIds??[];
}
