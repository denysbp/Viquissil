// Active categories for new customer bookings.
export const bookingCategoryIds = [1, 4, 5, 7];
export const bookingCategory = (id) => bookingCategoryIds.includes(Number(id));
export function requireBookingCategory(id) {
  if (!bookingCategory(id))
    throw Error(
      'Serviço não encontrado no catálogo da Viquissil.',
    );
}
