/** Wrap a db so `transaction()` can be intercepted (to count or break writes). */
export function wrapDb(db: IDBDatabase, onTransaction: (mode: IDBTransactionMode | undefined) => void): IDBDatabase {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'transaction') {
        return (stores: string | string[], mode?: IDBTransactionMode) => {
          onTransaction(mode)
          return target.transaction(stores, mode)
        }
      }
      const v = Reflect.get(target, prop, target)
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
}
