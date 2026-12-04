import type { Request, Response } from 'express';

export default function health(_req: Request, res: Response) {
  res.json({ status: 'ok', service: 'nexshelf' });
}
