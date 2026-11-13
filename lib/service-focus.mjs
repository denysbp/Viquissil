// Keep archived categories and bookings for history; only these accept new services.
export const bookingCategoryIds = [1, 4, 5, 7];
export const bookingCategory = (id) => bookingCategoryIds.includes(Number(id));
export function requireBookingCategory(id) {
  if (!bookingCategory(id))
    throw Error(
      'Este serviço já não está disponível para marcação. A Viquissil está focada em tranças e locs. Pode consultar os workshops pagos.',
    );
}
