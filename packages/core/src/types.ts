export interface FlagDefinition {
    key: string;
    enabled: boolean;
    rolloutPercentage?: number;
  }

export interface EvaluationContext{
    userId?: string;
}