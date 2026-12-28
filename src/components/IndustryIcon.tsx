import React from 'react';
import {
  Banknote,
  Building2,
  Compass,
  CreditCard,
  Factory,
  Landmark,
  LayoutGrid,
  Plane,
  ShoppingBag,
  TrendingUp,
  Users,
  Utensils,
} from 'lucide-react';

interface IndustryIconProps {
  name: string;
  className?: string;
}

export const IndustryIcon: React.FC<IndustryIconProps> = ({ name, className = 'h-4 w-4' }) => {
  switch (name) {
    case 'TrendingUp':
      return <TrendingUp className={className} />;
    case 'Compass':
      return <Compass className={className} />;
    case 'Plane':
      return <Plane className={className} />;
    case 'ShoppingBag':
      return <ShoppingBag className={className} />;
    case 'Utensils':
      return <Utensils className={className} />;
    case 'Factory':
      return <Factory className={className} />;
    case 'Building2':
      return <Building2 className={className} />;
    case 'Landmark':
      return <Landmark className={className} />;
    case 'CreditCard':
      return <CreditCard className={className} />;
    case 'Users':
      return <Users className={className} />;
    case 'Banknote':
      return <Banknote className={className} />;
    default:
      return <LayoutGrid className={className} />;
  }
};
