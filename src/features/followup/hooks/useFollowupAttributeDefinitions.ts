import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import { supabase } from "@/lib/supabase";
import { friendlyErrorMessage } from "@/lib/displayCopy";
import { getAdminViewTarget } from "@/lib/adminViewContext";
import { useAuth } from "@/context/useAuth";
import { CW_DATA_PLANE } from "@/infrastructure/supabase/cwDataPlane";
import {
    LOCAL_ATTRIBUTE_DEFINITIONS,
    inferAttributeDefinitionsFromConversations,
    mergeAttributeDefinitions,
    normalizeAttributeDefinitions,
    type AttributeDefinition,
} from "../model/leadActionQueueModel";

type UseFollowupAttributeDefinitionsParams = {
    conversations: unknown[];
};

const ATTRIBUTE_DEFINITION_COLUMNS = [
    "attribute_key",
    "attribute_display_name",
    "attribute_display_type",
    "attribute_values",
    "attribute_scope",
    "attribute_model",
    "regex_pattern",
    "regex_cue",
    "attribute_description",
].join(", ");

export const useFollowupAttributeDefinitions = ({
    conversations,
}: UseFollowupAttributeDefinitionsParams) => {
    const { organizationId } = useAuth();
    const [loadedAttributeDefinitions, setLoadedAttributeDefinitions] = useState<AttributeDefinition[]>([]);
    const [loadingAttributeDefinitions, setLoadingAttributeDefinitions] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const loadAttributeDefinitions = async () => {
            setLoadingAttributeDefinitions(true);
            // Respaldo desde la copia _v2 POR NEGOCIO. La tabla legacy
            // (cw.attribute_definitions) no tiene organization_id y su RLS es
            // por cuenta de Chatwoot, que dos Chatwoot self-hosted pueden
            // compartir (incidente 2026-09-24).
            const targetOrganizationId = organizationId || getAdminViewTarget()?.organizationId || "";
            try {
                const [liveResult, fallbackResult] = await Promise.allSettled([
                    chatwootService.getAttributeDefinitions(),
                    targetOrganizationId
                        ? supabase
                            .schema("cw")
                            .from(CW_DATA_PLANE.attributeDefinitions)
                            .select(ATTRIBUTE_DEFINITION_COLUMNS)
                            .eq("organization_id" as never, targetOrganizationId as never)
                            .order("attribute_display_name", { ascending: true })
                        : Promise.resolve({ data: [], error: null }),
                ]);
                const liveRawDefinitions =
                    liveResult.status === "fulfilled" ? liveResult.value : [];
                const fallbackDefinitions =
                    fallbackResult.status === "fulfilled" && !fallbackResult.value.error
                        ? (fallbackResult.value.data || []) as unknown[]
                        : [];

                const mergedDefinitions = mergeAttributeDefinitions(
                    normalizeAttributeDefinitions(liveRawDefinitions || []),
                    normalizeAttributeDefinitions(fallbackDefinitions as Record<string, unknown>[]),
                );

                if (!cancelled) {
                    setLoadedAttributeDefinitions(mergedDefinitions);
                }
            } catch (attributeError) {
                console.error("Error loading external field definitions:", attributeError);
                if (!cancelled) {
                    setLoadedAttributeDefinitions([]);
                    toast.error(friendlyErrorMessage("loadFields"));
                }
            } finally {
                if (!cancelled) {
                    setLoadingAttributeDefinitions(false);
                }
            }
        };

        void loadAttributeDefinitions();

        return () => {
            cancelled = true;
        };
    }, [organizationId]);

    const inferredAttributeDefinitions = useMemo(
        () => inferAttributeDefinitionsFromConversations(conversations),
        [conversations],
    );

    const attributeDefinitions = useMemo(
        () => mergeAttributeDefinitions(LOCAL_ATTRIBUTE_DEFINITIONS, loadedAttributeDefinitions, inferredAttributeDefinitions),
        [loadedAttributeDefinitions, inferredAttributeDefinitions],
    );

    const attributeDefinitionMap = useMemo(
        () => new Map(attributeDefinitions.map((definition) => [definition.key, definition])),
        [attributeDefinitions],
    );

    return {
        attributeDefinitions,
        attributeDefinitionMap,
        loadingAttributeDefinitions,
    };
};
