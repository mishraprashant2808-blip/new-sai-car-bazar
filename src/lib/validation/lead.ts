import { z } from "zod";

export const leadSchema = z.object({
  vehicle_id: z.string().max(100).optional(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  phone: z.string().trim().regex(/^[0-9]{10,12}$/, "Please enter a valid 10-digit mobile number"),
  email: z.string().trim().email("Invalid email address").optional().or(z.literal("")),
  message: z.string().max(2000).optional(),
  source: z.string().max(60).default("website_enquiry"),
});

export type LeadFormData = z.infer<typeof leadSchema>;
