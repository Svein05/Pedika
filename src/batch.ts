import { z } from "zod";
import {
  collections,
  commandSchema,
  execute,
  type Command,
  type State,
} from "./domain";

export const batchSchema = z.array(commandSchema).min(1).max(20);
export class BatchError extends Error {
  constructor(
    message: string,
    public operationIndex?: number,
  ) {
    super(message);
  }
}
export function changedRecords(before: State, after: State) {
  return collections.flatMap((collection) => {
    const old = new Map(
      before[collection].map((record) => [record.id, JSON.stringify(record)]),
    );
    return after[collection]
      .filter((record) => old.get(record.id) !== JSON.stringify(record))
      .map((record) => ({ collection, record }));
  });
}
export function executeBatch(
  state: State,
  input: Command[],
  timestamp = new Date().toISOString(),
) {
  const validation = batchSchema.safeParse(input);
  if (!validation.success) {
    const path = validation.error.issues[0]?.path;
    throw new BatchError(
      "Revisa los campos. Cada guardado admite hasta 20 operaciones.",
      typeof path?.[0] === "number" ? path[0] : undefined,
    );
  }
  let next = state;
  validation.data.forEach((command, index) => {
    try {
      next = execute(next, command, timestamp);
    } catch (error) {
      throw new BatchError(
        error instanceof Error ? error.message : "Revisa la operación.",
        index,
      );
    }
  });
  if (changedRecords(state, next).length > 40)
    throw new BatchError(
      "Este cambio afecta demasiados registros. Guarda menos filas a la vez.",
    );
  return next;
}
