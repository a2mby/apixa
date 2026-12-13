// Strict type-equality helpers. `Equal` rejects `any` on either side and distinguishes optional/readonly/intersection shape.
export type IsAny<T> = 0 extends 1 & T ? true : false;
export type IsNever<T> = [T] extends [never] ? true : false;
export type Identical<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
export type Equal<A, B> =
  IsAny<A> extends true ? false : IsAny<B> extends true ? false : Identical<A, B>;
/** Compile-time assertion: `Expect<Equal<A, B>>` fails to compile when the types differ. */
export type Expect<T extends true> = T;
export type Not<T extends boolean> = T extends true ? false : true;
