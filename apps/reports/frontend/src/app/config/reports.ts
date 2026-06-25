export interface ReportTile {
  id: string;
  title: string;
  description: string;
  embedUrl: string;
  icon: string;
}

export const reports: ReportTile[] = [
  {
    id: 'sales-overview',
    title: 'Sales Overview',
    description: 'Monthly sales metrics and KPIs across all regions',
    embedUrl: 'https://lookerstudio.google.com/embed/reporting/placeholder-1',
    icon: '📈',
  },
  {
    id: 'user-engagement',  
    title: 'User Engagement',
    description: 'DAU/MAU trends, session duration, and retention analysis',
    embedUrl: 'https://lookerstudio.google.com/embed/reporting/placeholder-2',
    icon: '👥',
  },
  {
    id: 'infrastructure-health',
    title: 'Infrastructure Health',
    description: 'Server uptime, latency, error rates, and resource utilization',
    embedUrl: 'https://lookerstudio.google.com/embed/reporting/placeholder-3',
    icon: '🖥️',
  },
  {
    id: 'cost-analysis',
    title: 'Cost Analysis', 
    description: 'GCP billing breakdown by service, project, and department',
    embedUrl: 'https://lookerstudio.google.com/embed/reporting/placeholder-4',
    icon: '💰',
  },
];
