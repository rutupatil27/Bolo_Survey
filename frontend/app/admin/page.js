import { redirect } from "next/navigation";

// The old admin dashboard is now split into Verify responses and Reports.
export default function Admin() {
  redirect("/responses");
}
