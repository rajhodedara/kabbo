import React from 'react';

export const TableIdentity: React.FC<{ caption?: string }> = ({ caption = 'A little memory. A little mischief.' }) => (
  <div className="table-identity">
    <span className="table-identity__mark" aria-hidden="true">♠</span>
    <div><strong>kabbo</strong><span>{caption}</span></div>
  </div>
);
