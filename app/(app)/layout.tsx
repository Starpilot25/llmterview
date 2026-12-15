import { requireViewer } from "@/lib/server/auth";
import { AppNav } from "@/components/AppNav";

// Every page in this group requires sign-in and an accepted notice (spec A1, A4). Signed-out visitors are
// redirected to the sign-in page before any content renders.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const v = await requireViewer();
  return (
    <>
      <AppNav name={v.name} email={v.email} picture={v.picture ?? null} isStaff={v.isStaff} role={v.role} />
      {children}
    </>
  );
}
