import { closeSession, route } from '@/server/http';

export const POST = route(() => closeSession('admin'));
