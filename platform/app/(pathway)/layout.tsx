import type { ReactNode } from "react";
import { MobileProgress } from "@/components/shell/MobileProgress";
import { Sidebar } from "@/components/shell/Sidebar";
import { ProfileProvider } from "@/lib/profile/store";

export default function PathwayLayout({ children }: { children: ReactNode }) {
  return (
    <ProfileProvider>
      <div className="flex h-dvh flex-col overflow-hidden md:flex-row">
        <Sidebar />
        <MobileProgress />
        <main className="relative min-h-0 min-w-0 flex-1">{children}</main>
      </div>
    </ProfileProvider>
  );
}
