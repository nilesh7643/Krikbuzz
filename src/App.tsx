import { useState } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import AuthScreen from '@/components/AuthScreen';
import MatchList from '@/components/MatchList';
import MatchView from '@/components/MatchView';
import RealMatches from '@/components/RealMatches';

function Shell() {
  const { user } = useAuth();
  const [openMatch, setOpenMatch] = useState<string | null>(null);

  if (!user) return <AuthScreen />;
  if (openMatch) return <MatchView matchId={openMatch} onBack={() => setOpenMatch(null)} />;
  return (
    <div>
      <MatchList onOpen={setOpenMatch} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-14 -mt-6">
        <RealMatches onOpen={setOpenMatch} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
