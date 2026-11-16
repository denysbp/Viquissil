// All customer service categories except standalone Twist can receive new booking requests.
export const bookingCategoryIds = [1, 2, 3, 4, 5, 7, 8, 9];
export const bookingCategory = (id) => bookingCategoryIds.includes(Number(id));
export function requireBookingCategory(id) {
  if (!bookingCategory(id))
    throw Error(
      'Serviço não encontrado no catálogo da Viquissil.',
    );
}
