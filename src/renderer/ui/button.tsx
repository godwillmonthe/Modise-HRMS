import React from 'react';
import {Slot} from '@radix-ui/react-slot';
import {cva, type VariantProps} from 'class-variance-authority';
import {cn} from '@/lib/utils';

const variants=cva('inline-flex items-center justify-center rounded-md px-4 py-2 font-semibold focus-visible:outline-offset-2 disabled:opacity-50',{
  variants:{variant:{default:'bg-brand text-white',secondary:'border border-current bg-transparent text-inherit'}},
  defaultVariants:{variant:'default'}
});
export function Button({asChild,variant,className,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>&VariantProps<typeof variants>&{asChild?:boolean}){
  const Component=asChild?Slot:'button';
  return <Component className={cn(variants({variant}),className)} {...props}/>;
}
