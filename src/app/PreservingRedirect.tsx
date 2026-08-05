import { Navigate, useLocation } from 'react-router-dom';

export const PreservingRedirect = ({ to }: { to: string }) => {
    const location = useLocation();
    return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
};

export default PreservingRedirect;
