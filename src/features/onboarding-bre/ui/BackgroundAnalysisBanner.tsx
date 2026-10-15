import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { analysisTimingLabel } from "@/features/onboarding-bre/ui/steps/ProcessingStep";

export const BackgroundAnalysisBanner = ({ run }: { run: OnboardingBreProjectV1["latestRun"] }) => {
    const [, setClockTick] = useState(0);
    useEffect(() => {
        const interval = window.setInterval(() => setClockTick((current) => current + 1), 1000);
        return () => window.clearInterval(interval);
    }, []);
    return (
        <Alert className="mb-5">
            <Loader2 className="h-4 w-4 animate-spin" />
            <AlertTitle>Análisis en segundo plano</AlertTitle>
            <AlertDescription>
                Puedes seguir usando el resto del onboarding con normalidad. {analysisTimingLabel(run)}
            </AlertDescription>
        </Alert>
    );
};
