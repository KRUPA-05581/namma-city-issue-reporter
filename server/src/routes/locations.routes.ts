import { Router } from 'express';
import { z } from 'zod';
import { resolveWardByCoordinates, reverseGeocodeCached } from '../services/locationService.js';

export const locationsRouter = Router();

const lookupQuerySchema = z.object({
  lat: z.coerce.number().min(12.5).max(13.5),
  lng: z.coerce.number().min(77.2).max(78.0),
});

locationsRouter.get('/lookup', async (req, res, next) => {
  try {
    const { lat, lng } = lookupQuerySchema.parse(req.query);
    const [ward, suggestedAddress] = await Promise.all([
      resolveWardByCoordinates(lat, lng),
      reverseGeocodeCached(lat, lng),
    ]);

    res.json({
      ward,
      suggestedAddress,
    });
  } catch (err) {
    next(err);
  }
});
