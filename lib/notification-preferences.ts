import { z } from "zod";

export const notificationSchema = z.strictObject({
  dailySummary: z.boolean(),
  daytimeReview: z.boolean(),
  closingReview: z.boolean(),
  pendingReviews: z.boolean(),
  cardPayments: z.boolean(),
  threeDays: z.boolean(),
  tomorrow: z.boolean(),
  today: z.boolean(),
});

export type NotificationPreferences = z.infer<typeof notificationSchema>;

export const defaultNotifications: NotificationPreferences = {
  dailySummary: true,
  daytimeReview: false,
  closingReview: true,
  pendingReviews: true,
  cardPayments: true,
  threeDays: true,
  tomorrow: true,
  today: true,
};
