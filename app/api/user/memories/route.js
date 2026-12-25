import { route } from "@/lib/route";
import { memorySchema } from "@/lib/validations/user";
import { addMemory, listMemories } from "@/services/user.service";

export const GET = route(({ userId }) => listMemories(userId));
export const POST = route(({ userId, input }) => addMemory(userId, input), { body: memorySchema, status: 201 });
