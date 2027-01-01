import { Link, useLocation } from 'react-router-dom';
import { Compass, Search } from 'lucide-react';
import { Header } from '../../components/Header';
import { Button } from '@/coss/components/button';
import { EmptyState, Page } from '../../shell/kit';
import { useCommandMenu } from '../../shell/CommandMenu';

export function NotFoundInApp() {
  const { pathname } = useLocation();
  return (
    <>
      <Header title="Page not found" />
      <Page>
        <EmptyState icon={Compass} title="There's no page here" description={<>Nothing lives at <code className="font-mono">{pathname}</code>. It may have moved.</>}
          action={<div className="flex gap-2"><Button variant="outline" onClick={() => useCommandMenu.getState().setOpen(true)}><Search /> Search pages</Button><Button render={<Link to="/dashboard" />}>Go to the dashboard</Button></div>} />
      </Page>
    </>
  );
}
