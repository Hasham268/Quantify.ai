"use client";

import { AuthGate } from "@/components/auth-gate";
import { BidDesk } from "@/components/bid-desk";
import { logout } from "@/lib/api";

export default function Home() {
  return (
    <AuthGate>
      {(auth, onLogout) => (
        <BidDesk
          auth={auth}
          onLogout={() => {
            void logout();
            onLogout();
          }}
        />
      )}
    </AuthGate>
  );
}
